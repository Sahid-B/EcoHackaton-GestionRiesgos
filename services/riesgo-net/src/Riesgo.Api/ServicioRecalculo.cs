using System.Globalization;
using System.Text.Json;
using NetTopologySuite.Geometries;
using Npgsql;
using NpgsqlTypes;

namespace Riesgo.Api;

/// <summary>
/// Aplica un evento a la base y recalcula las zonas de su ciudad, todo en una transacción:
/// evento_id procesado, dato guardado, niveles actualizados y riesgo_alto publicado (con confirmación)
/// antes del commit. Si algo falla, nada queda a medias y el mensaje va a la DLQ.
/// </summary>
public sealed class ServicioRecalculo(
    NpgsqlDataSource datos, RepositorioRiesgo repo, Publicador publicador, ILogger<ServicioRecalculo> log)
{
    public const string RoutingKeyRiesgoAlto = "alertas.riesgo_alto";
    private static readonly TimeSpan VigenciaAlerta = TimeSpan.FromHours(6);

    public async Task ProcesarAsync(EventoEntrante ev, CancellationToken ct)
    {
        if (ev.Version > Eventos.VersionConocida)
            log.LogWarning("Evento {Tipo} con version {Version} > {Conocida}; se procesan los campos conocidos",
                ev.Tipo, ev.Version, Eventos.VersionConocida);

        await using var conn = await datos.OpenConnectionAsync(ct);
        await using var tx = await conn.BeginTransactionAsync(ct);

        if (await Ejecutar(conn, "INSERT INTO eventos_procesados (evento_id) VALUES ($1) ON CONFLICT DO NOTHING", ct, ev.EventoId) == 0)
        {
            log.LogInformation("Evento {EventoId} repetido; se descarta", ev.EventoId);
            return;
        }
        await Ejecutar(conn, "DELETE FROM eventos_procesados WHERE procesado_en < now() - interval '24 hours'", ct);

        string ciudad;
        switch (ev.Datos)
        {
            case LluviaExtrema l:
                ciudad = l.Ciudad;
                // Solo reemplaza la medición guardada si esta es más reciente.
                await Ejecutar(conn,
                    """
                    INSERT INTO lluvias (ciudad, lluvia_mm_1h, lluvia_mm_24h, marea_m, umbral_mm_1h, umbral_mm_24h, umbral_marea_m, medido_en)
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                    ON CONFLICT (ciudad) DO UPDATE SET
                        lluvia_mm_1h = EXCLUDED.lluvia_mm_1h, lluvia_mm_24h = EXCLUDED.lluvia_mm_24h,
                        marea_m = EXCLUDED.marea_m, umbral_mm_1h = EXCLUDED.umbral_mm_1h,
                        umbral_mm_24h = EXCLUDED.umbral_mm_24h, umbral_marea_m = EXCLUDED.umbral_marea_m,
                        medido_en = EXCLUDED.medido_en
                    WHERE lluvias.medido_en < EXCLUDED.medido_en
                    """, ct,
                    l.Ciudad, l.Lluvia.Mm1h, l.Lluvia.Mm24h, Nulo(l.Lluvia.MareaM), l.Lluvia.Umbral1h, l.Lluvia.Umbral24h,
                    Nulo(l.Lluvia.UmbralMareaM), l.MedidoEn);
                break;
            case ReporteConfirmado r:
                ciudad = r.Ciudad;
                await Ejecutar(conn,
                    """
                    INSERT INTO reportes_confirmados (reporte_id, ciudad, tipo_riesgo, geom, confirmado_en)
                    VALUES ($1, $2, $3, $4, $5)
                    ON CONFLICT (reporte_id) DO NOTHING
                    """, ct,
                    r.ReporteId, r.Ciudad, r.TipoRiesgo, new Point(r.Lon, r.Lat) { SRID = 4326 }, ev.OcurridoEn);
                break;
            default:
                throw new InvalidOperationException($"Datos no soportados: {ev.Datos.GetType().Name}");
        }

        await RecalcularCiudadAsync(conn, ciudad, ev.Tipo, ev.EventoId, ct);
        await tx.CommitAsync(ct);
    }

    /// <summary>Recalculo programado: baja las zonas cuando la lluvia o los reportes dejan de estar vigentes.</summary>
    public async Task RecalcularTodoAsync(CancellationToken ct)
    {
        foreach (var ciudad in Capas.Ciudades)
        {
            await using var conn = await datos.OpenConnectionAsync(ct);
            await using var tx = await conn.BeginTransactionAsync(ct);
            await RecalcularCiudadAsync(conn, ciudad, "recalculo_programado", null, ct);
            await tx.CommitAsync(ct);
        }
    }

    private sealed record ZonaRecalculo(
        Guid ZonaId, string Nombre, string TipoRiesgo, Nivel Actual, Nivel Base, double Lat, double Lon, int Reportes);

    private async Task RecalcularCiudadAsync(NpgsqlConnection conn, string ciudad, string disparadoPor, Guid? correlacion, CancellationToken ct)
    {
        // Serializa recálculos de la misma ciudad (consumidor y temporizador) hasta el commit.
        await Ejecutar(conn, "SELECT pg_advisory_xact_lock(hashtext($1))", ct, ciudad);

        var lluvia = await LluviaVigenteAsync(conn, ciudad, ct);
        var zonas = await ZonasAsync(conn, ciudad, ct);

        var cambios = new List<(ZonaRecalculo Zona, Nivel Nuevo)>();
        foreach (var z in zonas)
        {
            var nuevo = Recalculo.Calcular(z.Base, z.TipoRiesgo, lluvia, z.Reportes);
            if (nuevo != z.Actual) cambios.Add((z, nuevo));
        }
        if (cambios.Count == 0) return;

        await Ejecutar(conn,
            """
            UPDATE zonas_riesgo z
            SET nivel = v.nivel, nivel_base = coalesce(z.nivel_base, v.base), actualizado_en = now()
            FROM unnest($1::uuid[], $2::text[], $3::text[]) AS v(zona_id, nivel, base)
            WHERE z.zona_id = v.zona_id
            """, ct,
            cambios.Select(c => c.Zona.ZonaId).ToArray(),
            cambios.Select(c => Texto(c.Nuevo)).ToArray(),
            cambios.Select(c => Texto(c.Zona.Base)).ToArray());
        log.LogInformation("{Ciudad}: {Cambios} zonas cambian de nivel ({Disparo})", ciudad, cambios.Count, disparadoPor);

        foreach (var (z, nuevo) in cambios.Where(c => Recalculo.DebePublicar(c.Zona.Actual, c.Nuevo)))
            await PublicarRiesgoAltoAsync(ciudad, z, nuevo, lluvia, disparadoPor, correlacion, ct);
    }

    private async Task PublicarRiesgoAltoAsync(
        string ciudad, ZonaRecalculo z, Nivel nuevo, Lluvia? lluvia, string disparadoPor, Guid? correlacion, CancellationToken ct)
    {
        var centroide = new Point(z.Lon, z.Lat) { SRID = 4326 };
        var seguro = await repo.PuntoSeguroMasCercanoAsync(centroide, ct);
        var velocidad = await repo.VelocidadHundimientoAsync(centroide, ct);
        var eventoId = Guid.NewGuid();
        var ahora = DateTime.UtcNow;

        var sobre = new
        {
            evento_id = eventoId,
            tipo = "riesgo_alto",
            version = Eventos.VersionConocida,
            ocurrido_en = Iso(ahora),
            origen = "riesgo-net",
            correlacion_id = correlacion,
            datos = new
            {
                zona_id = z.ZonaId,
                zona_nombre = z.Nombre,
                ciudad,
                nivel = Texto(nuevo),
                nivel_anterior = Texto(z.Actual),
                tipo_riesgo = z.TipoRiesgo,
                mensaje = Semaforo.Mensaje(nuevo, z.TipoRiesgo),
                centroide = new { lat = z.Lat, lon = z.Lon },
                punto_seguro = seguro is null ? null : new
                {
                    punto_seguro_id = seguro.PuntoSeguroId, nombre = seguro.Nombre, tipo = seguro.Tipo,
                    lat = seguro.Lat, lon = seguro.Lon, distancia_m = seguro.DistanciaM,
                },
                factores = new
                {
                    lluvia_mm_24h = lluvia?.Mm24h,
                    marea_m = lluvia?.MareaM,
                    velocidad_mm_ano = velocidad,
                    reportes_confirmados_24h = z.Reportes,
                },
                disparado_por = disparadoPor,
                expira_en = Iso(ahora + VigenciaAlerta),
                personas_estimadas = (int?)null,
            },
        };
        publicador.Publicar(RoutingKeyRiesgoAlto, "riesgo_alto", eventoId, ahora, JsonSerializer.SerializeToUtf8Bytes(sobre));
        log.LogInformation("riesgo_alto {EventoId}: zona {Zona} {Anterior} -> {Nuevo} (correlacion {Correlacion})",
            eventoId, z.ZonaId, z.Actual, nuevo, correlacion);
    }

    private static async Task<Lluvia?> LluviaVigenteAsync(NpgsqlConnection conn, string ciudad, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand(
            $"""
            SELECT lluvia_mm_1h, lluvia_mm_24h, marea_m, umbral_mm_1h, umbral_mm_24h, umbral_marea_m
            FROM lluvias
            WHERE ciudad = $1 AND medido_en > now() - interval '{Recalculo.HorasVigenciaLluvia} hours'
            """, conn);
        cmd.Parameters.AddWithValue(ciudad);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return null;
        return new Lluvia(r.GetDouble(0), r.GetDouble(1), r.IsDBNull(2) ? null : r.GetDouble(2),
            r.GetDouble(3), r.GetDouble(4), r.IsDBNull(5) ? null : r.GetDouble(5));
    }

    private static async Task<List<ZonaRecalculo>> ZonasAsync(NpgsqlConnection conn, string ciudad, CancellationToken ct)
    {
        await using var cmd = new NpgsqlCommand(
            """
            SELECT z.zona_id, z.nombre, z.tipo_riesgo, z.nivel, coalesce(z.nivel_base, z.nivel),
                   ST_Y(c.p), ST_X(c.p),
                   (SELECT count(*) FROM reportes_confirmados r
                    WHERE r.tipo_riesgo = z.tipo_riesgo
                      AND r.confirmado_en > now() - interval '24 hours'
                      AND ST_Intersects(z.geom, r.geom))::int
            FROM zonas_riesgo z
            CROSS JOIN LATERAL (SELECT ST_PointOnSurface(z.geom) AS p) c
            WHERE z.ciudad = $1
            """, conn);
        cmd.Parameters.AddWithValue(ciudad);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        var zonas = new List<ZonaRecalculo>();
        while (await r.ReadAsync(ct))
        {
            zonas.Add(new ZonaRecalculo(r.GetGuid(0), r.GetString(1), r.GetString(2),
                Enum.Parse<Nivel>(r.GetString(3), true), Enum.Parse<Nivel>(r.GetString(4), true),
                Coordenada.Truncar6(r.GetDouble(5)), Coordenada.Truncar6(r.GetDouble(6)), r.GetInt32(7)));
        }
        return zonas;
    }

    private static async Task<int> Ejecutar(NpgsqlConnection conn, string sql, CancellationToken ct, params object[] valores)
    {
        await using var cmd = new NpgsqlCommand(sql, conn);
        foreach (var v in valores) cmd.Parameters.Add(v as NpgsqlParameter ?? new NpgsqlParameter { Value = v });
        return await cmd.ExecuteNonQueryAsync(ct);
    }

    private static NpgsqlParameter Nulo(double? v) =>
        new() { Value = v is { } x ? x : DBNull.Value, NpgsqlDbType = NpgsqlDbType.Double };

    private static string Texto(Nivel n) => n.ToString().ToLowerInvariant();

    private static string Iso(DateTime t) =>
        t.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture);
}
