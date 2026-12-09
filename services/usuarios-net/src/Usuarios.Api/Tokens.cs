using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;

namespace Usuarios.Api;

/// <summary>Emite el JWT HS256 que valida el Gateway (docs/api.md §2.2 y §2.3).</summary>
public sealed class Tokens
{
    private readonly SigningCredentials _credenciales;
    private readonly string _emisor;
    private readonly string _audiencia;
    private readonly int _minutos;

    public Tokens(string secretoBase64, string emisor, string audiencia, int minutos)
    {
        // Convert.FromBase64String DECODIFICA: la clave son los bytes, nunca UTF8.GetBytes de la cadena.
        byte[] clave;
        try { clave = Convert.FromBase64String(secretoBase64); }
        catch (FormatException) { throw new InvalidOperationException("JWT_SECRETO debe ser Base64 estándar."); }
        if (clave.Length < 32)
            throw new InvalidOperationException("JWT_SECRETO debe tener al menos 32 bytes decodificados.");
        if (minutos <= 0)
            throw new InvalidOperationException("JWT_MINUTOS_EXPIRACION debe ser mayor que 0.");

        _credenciales = new SigningCredentials(new SymmetricSecurityKey(clave), SecurityAlgorithms.HmacSha256);
        _emisor = emisor;
        _audiencia = audiencia;
        _minutos = minutos;
    }

    public (string Token, DateTime ExpiraEn) Emitir(Guid usuarioId, string correo, string rol)
    {
        var ahora = DateTime.UtcNow;
        var expira = ahora.AddMinutes(_minutos);
        var token = new JsonWebTokenHandler().CreateToken(new SecurityTokenDescriptor
        {
            Claims = new Dictionary<string, object>
            {
                ["sub"] = usuarioId.ToString(),
                ["correo"] = correo,
                ["rol"] = rol,
            },
            Issuer = _emisor,
            Audience = _audiencia,
            IssuedAt = ahora,
            NotBefore = ahora,
            Expires = expira,
            SigningCredentials = _credenciales,
        });
        return (token, expira);
    }
}
