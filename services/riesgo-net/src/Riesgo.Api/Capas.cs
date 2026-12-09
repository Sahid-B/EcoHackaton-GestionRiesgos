namespace Riesgo.Api;

/// <summary>Valida los parámetros de GET /capas/{ciudad}/{tipo} (enums cerrados de docs/convenciones.md §5 y §6).</summary>
public static class Capas
{
    public static readonly string[] Ciudades = ["guayaquil", "santo-domingo", "esmeraldas", "san-vicente", "babahoyo"];
    public static readonly string[] Tipos = ["inundacion", "socavon", "deslave"];
    private static readonly string[] Niveles = ["verde", "amarillo", "naranja", "rojo"];

    /// <returns>Los niveles a incluir, o los errores por campo si algún valor no pertenece a su enum.</returns>
    public static (string[] Niveles, List<ErrorCampo> Errores) Validar(string ciudad, string tipo, string? nivelMinimo)
    {
        var errores = new List<ErrorCampo>();
        if (!Ciudades.Contains(ciudad))
            errores.Add(new ErrorCampo("ciudad", $"Debe ser uno de: {string.Join(", ", Ciudades)}."));
        if (!Tipos.Contains(tipo))
            errores.Add(new ErrorCampo("tipo", $"Debe ser uno de: {string.Join(", ", Tipos)}."));

        var desde = nivelMinimo is null ? 0 : Array.IndexOf(Niveles, nivelMinimo);
        if (desde < 0)
            errores.Add(new ErrorCampo("nivel_minimo", $"Debe ser uno de: {string.Join(", ", Niveles)}."));

        return (errores.Count > 0 ? [] : Niveles[desde..], errores);
    }
}
