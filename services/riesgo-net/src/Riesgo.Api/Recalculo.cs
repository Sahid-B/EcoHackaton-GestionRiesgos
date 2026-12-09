namespace Riesgo.Api;

/// <summary>Última medición de lluvia de la ciudad y los umbrales vigentes al medir.</summary>
public sealed record Lluvia(
    double Mm1h, double Mm24h, double? MareaM, double Umbral1h, double Umbral24h, double? UmbralMareaM);

/// <summary>Regla pura del recálculo de una zona (BACK-005), separada para probarla sin base de datos.</summary>
public static class Recalculo
{
    // Desde cuántos reportes confirmados en 24 h la zona sube uno o dos niveles.
    public const int ReportesUnNivel = 1;
    public const int ReportesDosNiveles = 3;
    // Lluvia que dobla la escalada: 1,5 veces el umbral de 24 h.
    public const double FactorLluviaFuerte = 1.5;
    // shortcut: una medición de lluvia deja de contar a las 6 h; afinar con MON-001 (#16) si publica más seguido.
    public const int HorasVigenciaLluvia = 6;

    /// <summary>
    /// Nivel = nivel base + escalada por lluvia + escalada por reportes, con tope en rojo.
    /// La lluvia solo afecta a inundación y deslave; la marea solo a inundación.
    /// </summary>
    public static Nivel Calcular(Nivel nivelBase, string tipoRiesgo, Lluvia? lluvia, int reportes24h)
    {
        var subida = 0;
        if (lluvia is not null && tipoRiesgo is "inundacion" or "deslave")
        {
            var mareaAlta = tipoRiesgo == "inundacion"
                && lluvia.MareaM is { } marea && lluvia.UmbralMareaM is { } umbral && marea >= umbral;
            var supera = lluvia.Mm24h >= lluvia.Umbral24h || lluvia.Mm1h >= lluvia.Umbral1h;
            var fuerte = lluvia.Mm24h >= FactorLluviaFuerte * lluvia.Umbral24h || (supera && mareaAlta);
            subida = fuerte ? 2 : supera || mareaAlta ? 1 : 0;
        }
        subida += reportes24h >= ReportesDosNiveles ? 2 : reportes24h >= ReportesUnNivel ? 1 : 0;

        return (Nivel)Math.Min((int)nivelBase + subida, (int)Nivel.Rojo);
    }

    /// <summary>D9: riesgo_alto solo cuando el nivel SUBE y queda en naranja o rojo.</summary>
    public static bool DebePublicar(Nivel anterior, Nivel nuevo) => nuevo > anterior && nuevo >= Nivel.Naranja;
}
