using System.Text.Json;
using System.Text.Json.Serialization;

namespace Riesgo.Api;

public sealed record LluviaExtrema(string Ciudad, DateTime MedidoEn, Lluvia Lluvia);
public sealed record ReporteConfirmado(Guid ReporteId, string Ciudad, string TipoRiesgo, double Lat, double Lon);

/// <summary>Evento entrante ya validado. <see cref="Datos"/> es LluviaExtrema o ReporteConfirmado.</summary>
public sealed record EventoEntrante(Guid EventoId, string Tipo, int Version, DateTime OcurridoEn, object Datos);

/// <summary>Lee el sobre común de docs/eventos.md §2. Lanza FormatException si falta algo obligatorio.</summary>
public static class Eventos
{
    public const int VersionConocida = 1;

    // Campos desconocidos se ignoran (regla 2 de docs/eventos.md); por eso todo es anulable.
    private sealed record Sobre(
        [property: JsonPropertyName("evento_id")] Guid? EventoId,
        [property: JsonPropertyName("tipo")] string? Tipo,
        [property: JsonPropertyName("version")] int? Version,
        [property: JsonPropertyName("ocurrido_en")] DateTime? OcurridoEn,
        [property: JsonPropertyName("datos")] JsonElement? Datos);

    private sealed record Umbrales(
        [property: JsonPropertyName("lluvia_mm_1h")] double? LluviaMm1h,
        [property: JsonPropertyName("lluvia_mm_24h")] double? LluviaMm24h,
        [property: JsonPropertyName("marea_m")] double? MareaM);

    private sealed record DatosLluvia(
        [property: JsonPropertyName("ciudad")] string? Ciudad,
        [property: JsonPropertyName("medido_en")] DateTime? MedidoEn,
        [property: JsonPropertyName("lluvia_mm_1h")] double? LluviaMm1h,
        [property: JsonPropertyName("lluvia_mm_24h")] double? LluviaMm24h,
        [property: JsonPropertyName("marea_m")] double? MareaM,
        [property: JsonPropertyName("umbrales")] Umbrales? Umbrales);

    private sealed record DatosReporte(
        [property: JsonPropertyName("reporte_id")] Guid? ReporteId,
        [property: JsonPropertyName("ciudad")] string? Ciudad,
        [property: JsonPropertyName("tipo_riesgo")] string? TipoRiesgo,
        [property: JsonPropertyName("lat")] double? Lat,
        [property: JsonPropertyName("lon")] double? Lon);

    /// <param name="tipoEsperado">El tipo que corresponde a la cola de la que llegó el mensaje.</param>
    public static EventoEntrante Leer(ReadOnlySpan<byte> cuerpo, string tipoEsperado)
    {
        Sobre s;
        try { s = JsonSerializer.Deserialize<Sobre>(cuerpo) ?? throw new FormatException("Cuerpo vacío."); }
        catch (JsonException e) { throw new FormatException($"JSON inválido: {e.Message}"); }

        if (s.EventoId is not { } id || s.Version is not { } version || s.OcurridoEn is not { } ocurrido
            || s.Datos is not { ValueKind: JsonValueKind.Object } datos)
            throw new FormatException("Faltan campos obligatorios del sobre (evento_id, version, ocurrido_en o datos).");
        if (s.Tipo != tipoEsperado)
            throw new FormatException($"Tipo '{s.Tipo}' en la cola de '{tipoEsperado}'.");

        object leido;
        try { leido = tipoEsperado == "lluvia_extrema" ? LeerLluvia(datos) : LeerReporte(datos); }
        catch (JsonException e) { throw new FormatException($"datos con tipos inválidos: {e.Message}"); }
        return new EventoEntrante(id, tipoEsperado, version, ocurrido.ToUniversalTime(), leido);
    }

    private static LluviaExtrema LeerLluvia(JsonElement json)
    {
        var d = json.Deserialize<DatosLluvia>()!;
        Ciudad(d.Ciudad);
        if (d.MedidoEn is not { } medido || d.LluviaMm1h is not { } mm1h || d.LluviaMm24h is not { } mm24h
            || d.Umbrales?.LluviaMm1h is not { } u1h || d.Umbrales.LluviaMm24h is not { } u24h)
            throw new FormatException("lluvia_extrema sin medido_en, lluvia_mm_1h, lluvia_mm_24h o umbrales.");
        return new LluviaExtrema(d.Ciudad!, medido.ToUniversalTime(),
            new Lluvia(mm1h, mm24h, d.MareaM, u1h, u24h, d.Umbrales.MareaM));
    }

    private static ReporteConfirmado LeerReporte(JsonElement json)
    {
        var d = json.Deserialize<DatosReporte>()!;
        Ciudad(d.Ciudad);
        if (d.ReporteId is not { } id || d.Lat is not { } lat || d.Lon is not { } lon)
            throw new FormatException("reporte_confirmado sin reporte_id, lat o lon.");
        if (!Capas.Tipos.Contains(d.TipoRiesgo))
            throw new FormatException($"tipo_riesgo desconocido: '{d.TipoRiesgo}'.");
        if (lat is < -90 or > 90 || lon is < -180 or > 180)
            throw new FormatException("lat/lon fuera de rango.");
        return new ReporteConfirmado(id, d.Ciudad!, d.TipoRiesgo!, lat, lon);
    }

    private static void Ciudad(string? ciudad)
    {
        if (!Capas.Ciudades.Contains(ciudad)) throw new FormatException($"ciudad desconocida: '{ciudad}'.");
    }
}
