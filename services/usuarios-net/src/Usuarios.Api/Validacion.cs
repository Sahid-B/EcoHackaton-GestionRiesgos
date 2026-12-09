using System.Net.Mail;

namespace Usuarios.Api;

public sealed record ErrorCampo(string Campo, string Mensaje);

public sealed record RegistroPeticion(string? Correo, string? Password, string? Nombre, string? Ciudad, string? Rol);
public sealed record LoginPeticion(string? Correo, string? Password);

public sealed record RegistroValido(string Correo, string Password, string Nombre, string Ciudad);

/// <summary>Reglas de RegistroPeticion en docs/openapi.yaml.</summary>
public static class Validacion
{
    public static readonly string[] Ciudades = ["guayaquil", "santo-domingo", "esmeraldas", "san-vicente", "babahoyo"];

    public static string NormalizarCorreo(string correo) => correo.Trim().ToLowerInvariant();

    /// <returns>
    /// Faltantes o mal formados → errores 400; valores fuera de enum (ciudad, rol) → errores 422.
    /// </returns>
    public static (RegistroValido? Valido, List<ErrorCampo> Errores400, List<ErrorCampo> Errores422) Registro(RegistroPeticion p)
    {
        var e400 = new List<ErrorCampo>();
        var e422 = new List<ErrorCampo>();

        var correo = p.Correo is null ? "" : NormalizarCorreo(p.Correo);
        if (correo.Length == 0) e400.Add(new("correo", "Es obligatorio."));
        else if (correo.Length > 160 || !EsCorreo(correo)) e400.Add(new("correo", "No es un correo válido."));

        if (string.IsNullOrEmpty(p.Password)) e400.Add(new("password", "Es obligatorio."));
        else if (p.Password.Length is < 10 or > 128) e400.Add(new("password", "Debe tener entre 10 y 128 caracteres."));

        var nombre = p.Nombre?.Trim() ?? "";
        if (nombre.Length == 0) e400.Add(new("nombre", "Es obligatorio."));
        else if (nombre.Length is < 3 or > 120) e400.Add(new("nombre", "Debe tener entre 3 y 120 caracteres."));

        if (string.IsNullOrEmpty(p.Ciudad)) e400.Add(new("ciudad", "Es obligatorio."));
        else if (!Ciudades.Contains(p.Ciudad)) e422.Add(new("ciudad", $"Debe ser uno de: {string.Join(", ", Ciudades)}."));

        // El registro público solo crea ciudadanos; `autoridad` se otorga a mano (ver README).
        if (p.Rol is not null && p.Rol != "ciudadano")
            e422.Add(new("rol", "El registro público solo acepta el rol ciudadano."));

        var valido = e400.Count == 0 && e422.Count == 0
            ? new RegistroValido(correo, p.Password!, nombre, p.Ciudad!)
            : null;
        return (valido, e400, e422);
    }

    private static bool EsCorreo(string correo) =>
        MailAddress.TryCreate(correo, out var m) && m.Address == correo && m.Host.Contains('.');
}
