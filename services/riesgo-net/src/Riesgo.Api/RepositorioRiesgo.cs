using NetTopologySuite.Geometries;
using Npgsql;

namespace Riesgo.Api;

public sealed record PuntoSeguro(Guid PuntoSeguroId, string Nombre, string Tipo, double Lat, double Lon, int DistanciaM);

/// <summary>Consultas espaciales sobre el esquema de db/01_esquema.sql (usan sus índices GIST).</summary>
public sealed class RepositorioRiesgo(NpgsqlDataSource datos)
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
}
