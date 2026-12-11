using NetTopologySuite.Geometries;
using Npgsql;

namespace Riesgo.Api;

public sealed record PuntoSeguro(Guid PuntoSeguroId, string Nombre, string Tipo, double Lat, double Lon, int DistanciaM);

/// <summary>Consultas espaciales sobre el esquema de db/01_esquema.sql (usan sus índices GIST).</summary>
public sealed class RepositorioRiesgo(NpgsqlDataSource datos) : IFuenteEvacuacion
{
    // Distancia máxima para atribuir a un punto la medición InSAR más cercana.
    private const int RadioHundimientoM = 100;
    // Más lejos que esto no es un punto seguro útil (sería de otra ciudad): se devuelve null.
    private const int RadioPuntoSeguroM = 15_000;

    public async Task<List<ZonaEncontrada>> ZonasEnAsync(Point p, CancellationToken ct)
    {
        await using var cmd = datos.CreateCommand(
            """
            SELECT zona_id, nombre, ciudad, tipo_riesgo, nivel, actualizado_en
            FROM zonas_riesgo
            WHERE ST_Intersects(geom, $1)
            """);
        cmd.Parameters.AddWithValue(p);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        var zonas = new List<ZonaEncontrada>();
        while (await r.ReadAsync(ct))
        {
            zonas.Add(new ZonaEncontrada(
                r.GetGuid(0), r.GetString(1), r.GetString(2), r.GetString(3),
                Enum.Parse<Nivel>(r.GetString(4), ignoreCase: true), r.GetDateTime(5)));
        }
        return zonas;
    }

    /// <summary>FeatureCollection RFC 7946 armada en PostGIS (usa ix_zonas_riesgo_ciudad_tipo).</summary>
    public async Task<string> CapaGeoJsonAsync(string ciudad, string tipo, string[] niveles, CancellationToken ct)
    {
        await using var cmd = datos.CreateCommand(
            """
            SELECT json_build_object(
                'type', 'FeatureCollection',
                'features', coalesce(json_agg(json_build_object(
                    'type', 'Feature',
                    'geometry', ST_AsGeoJSON(geom, 6)::json,
                    'properties', json_build_object(
                        'zona_id', zona_id,
                        'nombre', nombre,
                        'ciudad', ciudad,
                        'tipo_riesgo', tipo_riesgo,
                        'nivel', nivel,
                        'area_m2', round(ST_Area(geom::geography)),
                        'fuente', fuente,
                        'actualizado_en', to_char(actualizado_en AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
                ) ORDER BY nombre), '[]'::json)
            )::text
            FROM zonas_riesgo
            WHERE ciudad = $1 AND tipo_riesgo = $2 AND nivel = ANY($3)
            """);
        cmd.Parameters.AddWithValue(ciudad);
        cmd.Parameters.AddWithValue(tipo);
        cmd.Parameters.AddWithValue(niveles);
        return (string)(await cmd.ExecuteScalarAsync(ct))!;
    }

    /// <summary>Lluvia y marea vigentes de la ciudad del punto, y reportes confirmados en 24 h dentro de la zona.</summary>
    public async Task<(double? Lluvia24h, double? Marea, int Reportes24h)> FactoresAsync(Point p, Guid? zonaId, CancellationToken ct)
    {
        await using var cmd = datos.CreateCommand(
            $"""
            SELECT l.lluvia_mm_24h, l.marea_m,
                   (SELECT count(*) FROM reportes_confirmados r JOIN zonas_riesgo z ON z.zona_id = $2
                    WHERE r.tipo_riesgo = z.tipo_riesgo
                      AND r.confirmado_en > now() - interval '24 hours'
                      AND ST_Intersects(z.geom, r.geom))::int
            FROM (SELECT 1) x
            LEFT JOIN ciudades c ON ST_Intersects(c.limite, $1)
            LEFT JOIN lluvias l ON l.ciudad = c.slug
                               AND l.medido_en > now() - interval '{Recalculo.HorasVigenciaLluvia} hours'
            LIMIT 1
            """);
        cmd.Parameters.AddWithValue(p);
        cmd.Parameters.Add(new NpgsqlParameter { Value = (object?)zonaId ?? DBNull.Value, NpgsqlDbType = NpgsqlTypes.NpgsqlDbType.Uuid });
        await using var r = await cmd.ExecuteReaderAsync(ct);
        await r.ReadAsync(ct);
        return (r.IsDBNull(0) ? null : r.GetDouble(0), r.IsDBNull(1) ? null : r.GetDouble(1), r.GetInt32(2));
    }

    /// <summary>Hasta 2.000 indicadores InSAR negativos; no son socavones confirmados.</summary>
    public async Task<string> HundimientosGeoJsonAsync(string ciudad, CancellationToken ct)
    {
        await using var cmd = datos.CreateCommand(
            """
            WITH puntos AS (
                SELECT * FROM hundimientos
                WHERE ciudad = $1 AND velocidad_mm_ano BETWEEN -10000 AND 0
            ), muestra AS (
                SELECT * FROM puntos ORDER BY velocidad_mm_ano, hundimiento_id LIMIT 2000
            )
            SELECT json_build_object('type', 'FeatureCollection',
                'total', (SELECT count(*) FROM puntos), 'limite', 2000,
                'truncado', (SELECT count(*) > 2000 FROM puntos),
                'advertencia', 'Indicadores de deformación InSAR; no confirman socavones ni su estado actual.',
                'features', coalesce(json_agg(json_build_object('type', 'Feature',
                    'geometry', ST_AsGeoJSON(geom, 6)::json,
                    'properties', json_build_object('hundimiento_id', hundimiento_id, 'ciudad', ciudad,
                        'velocidad_mm_ano', velocidad_mm_ano, 'fuente', fuente,
                        'medido_en', to_char(medido_en AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')))
                    ORDER BY velocidad_mm_ano, hundimiento_id), '[]'::json))::text FROM muestra
            """);
        cmd.Parameters.AddWithValue(ciudad);
        return (string)(await cmd.ExecuteScalarAsync(ct))!;
    }

    public async Task<double?> VelocidadHundimientoAsync(Point p, CancellationToken ct)
    {
        // KNN (<->) por el índice GIST y luego la distancia real en metros.
        await using var cmd = datos.CreateCommand(
            $"""
            SELECT velocidad_mm_ano
            FROM (SELECT velocidad_mm_ano, geom FROM hundimientos ORDER BY geom <-> $1 LIMIT 1) h
            WHERE ST_DWithin(h.geom::geography, $1::geography, {RadioHundimientoM})
            """);
        cmd.Parameters.AddWithValue(p);
        return await cmd.ExecuteScalarAsync(ct) is double v ? v : null;
    }

    public async Task<PuntoSeguro?> PuntoSeguroMasCercanoAsync(Point p, CancellationToken ct)
    {
        // <-> ordena en grados; cerca del ecuador equivale al orden en metros.
        await using var cmd = datos.CreateCommand(
            $"""
            SELECT punto_seguro_id, nombre, tipo, ST_Y(geom), ST_X(geom), distancia
            FROM (SELECT *, ST_Distance(geom::geography, $1::geography) AS distancia
                  FROM puntos_seguros ORDER BY geom <-> $1 LIMIT 1) p
            WHERE distancia <= {RadioPuntoSeguroM}
            """);
        cmd.Parameters.AddWithValue(p);
        await using var r = await cmd.ExecuteReaderAsync(ct);
        if (!await r.ReadAsync(ct)) return null;
        return new PuntoSeguro(
            r.GetGuid(0), r.GetString(1), r.GetString(2),
            Coordenada.Truncar6(r.GetDouble(3)), Coordenada.Truncar6(r.GetDouble(4)),
            (int)Math.Round(r.GetDouble(5)));
    }

    public async Task<string> CiudadPuntoSeguroAsync(Guid id, CancellationToken ct)
    {
        await using var cmd = datos.CreateCommand("SELECT ciudad FROM puntos_seguros WHERE punto_seguro_id = $1");
        cmd.Parameters.AddWithValue(id);
        return (string)(await cmd.ExecuteScalarAsync(ct))!;
    }

    public async Task<string> ZonasRojasAsync(CancellationToken ct)
    {
        // El nivel 3 del requerimiento corresponde a 'rojo' en nuestro esquema.
        // Se incluyen todas las ciudades: un desvío puede salir del límite urbano.
        await using var cmd = datos.CreateCommand("""
            SELECT json_build_object('type','FeatureCollection','features',coalesce(json_agg(
              json_build_object('type','Feature','geometry',ST_AsGeoJSON(geom)::json,
                                'properties',json_build_object('nivel',nivel))), '[]'::json))::text
            FROM zonas_riesgo WHERE nivel = 'rojo'
            """);
        return (string)(await cmd.ExecuteScalarAsync(ct))!;
    }
}
