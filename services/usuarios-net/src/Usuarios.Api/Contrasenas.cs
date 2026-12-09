using System.Security.Cryptography;

namespace Usuarios.Api;

/// <summary>Hash PBKDF2-SHA256 con sal aleatoria. Formato: pbkdf2-sha256$iteraciones$sal$hash (Base64).</summary>
public static class Contrasenas
{
    private const int Iteraciones = 600_000; // recomendación OWASP 2023 para PBKDF2-SHA256
    private const int BytesSal = 16;
    private const int BytesHash = 32;

    public static string Hashear(string password)
    {
        var sal = RandomNumberGenerator.GetBytes(BytesSal);
        var hash = Rfc2898DeriveBytes.Pbkdf2(password, sal, Iteraciones, HashAlgorithmName.SHA256, BytesHash);
        return $"pbkdf2-sha256${Iteraciones}${Convert.ToBase64String(sal)}${Convert.ToBase64String(hash)}";
    }

    public static bool Verificar(string password, string guardado)
    {
        var partes = guardado.Split('$');
        if (partes.Length != 4 || partes[0] != "pbkdf2-sha256" || !int.TryParse(partes[1], out var iteraciones))
            return false;
        var esperado = Convert.FromBase64String(partes[3]);
        var calculado = Rfc2898DeriveBytes.Pbkdf2(
            password, Convert.FromBase64String(partes[2]), iteraciones, HashAlgorithmName.SHA256, esperado.Length);
        return CryptographicOperations.FixedTimeEquals(calculado, esperado);
    }
}
