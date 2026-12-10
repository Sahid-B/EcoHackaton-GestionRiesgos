using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using NetTopologySuite.Geometries;

namespace Riesgo.Api;

public interface IFuenteEvacuacion
{
    Task<PuntoSeguro?> PuntoSeguroMasCercanoAsync(Point p, CancellationToken ct);
    Task<string> CiudadPuntoSeguroAsync(Guid id, CancellationToken ct);
    Task<string> ZonasRojasAsync(CancellationToken ct);
}

public sealed class RutaNoDisponible(string mensaje) : Exception(mensaje);

/// <summary>Reúne fuentes actuales y delega solo el cálculo del grafo al módulo Python.</summary>
public sealed class ServicioEvacuacion(HttpClient http, IConfiguration config)
{
    public async Task<JsonNode> CalcularAsync(Point origen, PuntoSeguro destino, string zonas, string ciudad, CancellationToken ct)
    {
        var baseReportes = config["URL_REPORTES_RUTAS"] ?? "http://reportes-spring:8081";
        // Se consulta toda la lista pública; si fue truncada, no se calcula con obstáculos incompletos.
        var lista = await http.GetFromJsonAsync<JsonElement>($"{baseReportes.TrimEnd('/')}/reportes/mapa?ciudad={Uri.EscapeDataString(ciudad)}", ct);
        if (lista.GetProperty("hay_mas").GetBoolean())
            throw new RutaNoDisponible("Hay más reportes de los que se pudieron comprobar. No se calculó una ruta.");
        var bloqueos = lista.GetProperty("items").EnumerateArray().Where(r =>
            r.GetProperty("estado").GetString() == "confirmado" &&
            r.TryGetProperty("categoria", out var categoria) && categoria.GetString() == "via_bloqueada")
            .Select(r => new { lat = r.GetProperty("lat").GetDouble(), lon = r.GetProperty("lon").GetDouble() }).ToArray();
        var baseRutas = config["URL_RUTAS"] ?? "http://rutas-python:8003";
        using var respuesta = await http.PostAsJsonAsync($"{baseRutas.TrimEnd('/')}/ruta", new
        {
            ciudad, origen = new { lat = origen.Y, lon = origen.X },
            destino = new { lat = destino.Lat, lon = destino.Lon },
            zonas_rojas = JsonSerializer.Deserialize<JsonElement>(zonas), bloqueos,
        }, ct);
        if (respuesta.StatusCode == System.Net.HttpStatusCode.UnprocessableEntity)
            throw new RutaNoDisponible("No hay un recorrido calculable con la red vial y los obstáculos disponibles.");
        respuesta.EnsureSuccessStatusCode();
        var ruta = await respuesta.Content.ReadFromJsonAsync<JsonNode>(cancellationToken: ct)
            ?? throw new RutaNoDisponible("El cálculo no devolvió una ruta utilizable.");
        if (ruta["type"]?.GetValue<string>() != "Feature" || ruta["geometry"]?["type"]?.GetValue<string>() != "LineString")
            throw new RutaNoDisponible("La respuesta del cálculo no se pudo comprobar.");
        var propiedades = ruta["properties"]!.AsObject();
        propiedades["punto_seguro_id"] = destino.PuntoSeguroId.ToString();
        propiedades["advertencia"] = "Ruta orientativa, no verificada. Confirma la transitabilidad y sigue las indicaciones de las autoridades.";
        propiedades["obstaculos_consultados_en"] = DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'");
        return ruta;
    }
}

public static class EndpointsEvacuacion
{
    public static async Task<IResult> Consultar(HttpRequest req, IFuenteEvacuacion fuente, ServicioEvacuacion servicio, CancellationToken ct)
    {
        var (resultado, lat, lon, errores) = Coordenada.Validar(req.Query["lat"], req.Query["lon"]);
        req.HttpContext.Response.Headers.CacheControl = "no-store";
        if (resultado == Coordenada.Resultado.Invalida)
            return Problema(400, "solicitud_invalida", "Revisa los parámetros lat y lon.", req.Path);
        if (resultado == Coordenada.Resultado.FueraDeCobertura)
            return Problema(422, "fuera_de_cobertura", "La ubicación está fuera de cobertura.", req.Path);
        var origen = new Point(lon, lat) { SRID = 4326 };
        var puntoSeguro = await fuente.PuntoSeguroMasCercanoAsync(origen, ct);
        if (puntoSeguro is null)
            return Problema(404, "sin_punto_seguro", "No hay un punto seguro registrado a 15 km o menos.", req.Path);
        try
        {
            using var limite = CancellationTokenSource.CreateLinkedTokenSource(ct);
            limite.CancelAfter(TimeSpan.FromSeconds(12));
            var ciudad = await fuente.CiudadPuntoSeguroAsync(puntoSeguro.PuntoSeguroId, limite.Token);
            var zonas = await fuente.ZonasRojasAsync(limite.Token);
            var ruta = await servicio.CalcularAsync(origen, puntoSeguro, zonas, ciudad, limite.Token);
            return Results.Json(ruta, contentType: "application/geo+json", statusCode: 200);
        }
        catch (RutaNoDisponible e) { return Problema(422, "ruta_no_disponible", e.Message, req.Path); }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException or JsonException or InvalidOperationException or KeyNotFoundException)
        {
            return Problema(422, "ruta_no_disponible", "No se pudieron comprobar la red vial o los obstáculos actuales. Usa la dirección orientativa y consulta a las autoridades.", req.Path);
        }
    }

    private static IResult Problema(int status, string codigo, string detalle, string instancia) => Results.Json(new
    {
        type = $"https://alertabarrio.ec/errores/{codigo}", title = status == 404 ? "Punto seguro no encontrado" : "Ruta no disponible",
        status, detail = detalle, instance = instancia, codigo,
        ocurrido_en = DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'"),
    }, contentType: "application/problem+json", statusCode: status);
}
