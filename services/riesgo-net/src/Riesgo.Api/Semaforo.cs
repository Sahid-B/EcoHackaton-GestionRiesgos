namespace Riesgo.Api;

// El orden importa: un valor mayor es un riesgo mayor.
public enum Nivel { Verde, Amarillo, Naranja, Rojo }

public sealed record ZonaEncontrada(
    Guid ZonaId, string Nombre, string Ciudad, string TipoRiesgo, Nivel Nivel, DateTime ActualizadoEn);

public sealed record Evaluacion(Nivel Nivel, string? TipoRiesgo, ZonaEncontrada? Zona, string Mensaje);

/// <summary>Cálculo puro del semáforo (sin base de datos), para poder probarlo.</summary>
public static class Semaforo
{
    // shortcut: umbrales InSAR fijos para todas las ciudades; ajustarlos por ciudad cuando DATA-002 (#13) los justifique.
    public const double HundimientoNaranjaMmAno = -20;
    public const double HundimientoAmarilloMmAno = -10;

    /// <param name="zonas">Zonas de riesgo que contienen el punto.</param>
    /// <param name="velocidadMmAno">Velocidad InSAR más cercana al punto; negativo = se hunde; null = no medida.</param>
    public static Evaluacion Evaluar(IReadOnlyList<ZonaEncontrada> zonas, double? velocidadMmAno)
    {
        var zona = zonas
            .OrderByDescending(z => z.Nivel)
            .ThenBy(z => z.TipoRiesgo, StringComparer.Ordinal) // desempate estable
            .FirstOrDefault();

        var nivel = zona?.Nivel ?? Nivel.Verde;
        var tipo = nivel == Nivel.Verde ? null : zona!.TipoRiesgo;

        var porHundimiento = velocidadMmAno switch
        {
            <= HundimientoNaranjaMmAno => Nivel.Naranja,
            <= HundimientoAmarilloMmAno => Nivel.Amarillo,
            _ => Nivel.Verde,
        };
        if (porHundimiento > nivel)
        {
            nivel = porHundimiento;
            tipo = "socavon";
        }

        return new Evaluacion(nivel, tipo, zona, Mensaje(nivel, tipo));
    }

    public static string Mensaje(Nivel nivel, string? tipo)
    {
        if (nivel == Nivel.Verde || tipo is null) return "No hay riesgo detectado en tu ubicación.";

        var causa = tipo switch
        {
            "inundacion" => "Tu sector puede inundarse.",
            "socavon" => "El suelo se está hundiendo cerca de tu calle.",
            _ => "Hay peligro de deslave cerca de tu ubicación.",
        };
        var accion = nivel switch
        {
            Nivel.Amarillo => "Mantente atento a las alertas.",
            Nivel.Naranja => "Evita transitar por la zona y ubica tu punto seguro.",
            _ => "Sal de la zona y dirígete a tu punto seguro.",
        };
        return $"{causa} {accion}";
    }
}
