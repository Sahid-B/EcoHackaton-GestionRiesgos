using System.Globalization;

namespace Riesgo.Api;

public sealed record ErrorCampo(string Campo, string Mensaje);

/// <summary>Valida lat/lon de la query según docs/convenciones.md §1 y docs/api.md §3.3.</summary>
public static class Coordenada
{
    public enum Resultado { Ok, Invalida, FueraDeCobertura }

    public static (Resultado Resultado, double Lat, double Lon, List<ErrorCampo> Errores) Validar(string? lat, string? lon)
    {
        var errores = new List<ErrorCampo>();
        var la = Leer("lat", lat, errores);
        var lo = Leer("lon", lon, errores);
        if (errores.Count > 0) return (Resultado.Invalida, 0, 0, errores);

        // Rectángulo de Ecuador continental que cubre el proyecto.
        if (la < -5.2 || la > 1.5 || lo < -81.2 || lo > -75.0)
            return (Resultado.FueraDeCobertura, la, lo, errores);

        return (Resultado.Ok, Truncar6(la), Truncar6(lo), errores);
    }

    // Más de 6 decimales se truncan, no se rechazan.
    public static double Truncar6(double v) => Math.Truncate(v * 1e6) / 1e6;

    private static double Leer(string campo, string? valor, List<ErrorCampo> errores)
    {
        if (string.IsNullOrWhiteSpace(valor))
        {
            errores.Add(new ErrorCampo(campo, "Es obligatorio."));
            return 0;
        }
        if (!double.TryParse(valor, NumberStyles.Float, CultureInfo.InvariantCulture, out var v) || !double.IsFinite(v))
        {
            errores.Add(new ErrorCampo(campo, "Debe ser un número en grados decimales."));
            return 0;
        }
        return v;
    }
}
