using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Usuarios.Api;
using Xunit;

namespace Usuarios.Tests;

public class ContrasenasTests
{
    [Fact]
    public void HashCorrecto_SeVerificaYNoContieneLaContrasena()
    {
        var hash = Contrasenas.Hashear("Clave-Segura-2026");
        Assert.DoesNotContain("Clave-Segura-2026", hash);
        Assert.StartsWith("pbkdf2-sha256$600000$", hash);
        Assert.True(Contrasenas.Verificar("Clave-Segura-2026", hash));
        Assert.False(Contrasenas.Verificar("clave-segura-2026", hash));
    }

    [Fact]
    public void MismaContrasena_DaHashesDistintosPorLaSal() =>
        Assert.NotEqual(Contrasenas.Hashear("Clave-Segura-2026"), Contrasenas.Hashear("Clave-Segura-2026"));

    [Theory]
    [InlineData("")]
    [InlineData("texto-plano")]
    [InlineData("md5$1$abc$def")]
    public void HashMalFormado_NoVerifica(string guardado) =>
        Assert.False(Contrasenas.Verificar("Clave-Segura-2026", guardado));
}

public class TokensTests
{
    // Mismo secreto que TokensPrueba del Gateway: 48 bytes ASCII en Base64.
    private static readonly byte[] Clave = Encoding.ASCII.GetBytes("0123456789abcdef0123456789abcdef0123456789abcdef");
    private static readonly string Secreto = Convert.ToBase64String(Clave);
    private static readonly Guid Usuario = Guid.Parse("3f1a2b4c-5d6e-4f70-8a91-b2c3d4e5f607");

    private static JsonElement Parte(string token, int i)
    {
        var s = token.Split('.')[i].Replace('-', '+').Replace('_', '/');
        return JsonDocument.Parse(Convert.FromBase64String(s.PadRight(s.Length + (4 - s.Length % 4) % 4, '='))).RootElement;
    }

    [Fact]
    public void Token_EsHs256FirmadoConLosBytesDecodificadosDelSecreto()
    {
        var (token, _) = new Tokens(Secreto, "alertabarrio-usuarios", "alertabarrio-api", 120).Emitir(Usuario, "a@b.ec", "ciudadano");
        var partes = token.Split('.');
        Assert.Equal(3, partes.Length);
        Assert.Equal("HS256", Parte(token, 0).GetProperty("alg").GetString());

        // Verificación independiente, como la hace el Gateway: HMAC-SHA256 con Base64 DECODIFICADO.
        var firma = Convert.ToBase64String(HMACSHA256.HashData(Clave, Encoding.ASCII.GetBytes($"{partes[0]}.{partes[1]}")))
            .TrimEnd('=').Replace('+', '-').Replace('/', '_');
        Assert.Equal(firma, partes[2]);

        // Y NO con los bytes UTF-8 de la cadena Base64 (el error silencioso de docs/api.md §2.2).
        var firmaMal = Convert.ToBase64String(HMACSHA256.HashData(Encoding.UTF8.GetBytes(Secreto), Encoding.ASCII.GetBytes($"{partes[0]}.{partes[1]}")))
            .TrimEnd('=').Replace('+', '-').Replace('/', '_');
        Assert.NotEqual(firmaMal, partes[2]);
    }

    [Fact]
    public void Token_LlevaLosClaimsDelContrato()
    {
        var (token, expira) = new Tokens(Secreto, "alertabarrio-usuarios", "alertabarrio-api", 120).Emitir(Usuario, "a@b.ec", "autoridad");
        var c = Parte(token, 1);
        Assert.Equal(Usuario.ToString(), c.GetProperty("sub").GetString());
        Assert.Equal("a@b.ec", c.GetProperty("correo").GetString());
        Assert.Equal("autoridad", c.GetProperty("rol").GetString());
        Assert.Equal("alertabarrio-usuarios", c.GetProperty("iss").GetString());
        Assert.Equal("alertabarrio-api", c.GetProperty("aud").GetString());
        var iat = c.GetProperty("iat").GetInt64();
        var exp = c.GetProperty("exp").GetInt64();
        Assert.Equal(120 * 60, exp - iat);
        Assert.Equal(exp, new DateTimeOffset(expira).ToUnixTimeSeconds());
    }

    [Theory]
    [InlineData("no-es-base64!!")]
    [InlineData("c2hvcnQ=")] // "short": menos de 32 bytes
    public void SecretoInvalido_FallaAlConstruir(string secreto) =>
        Assert.Throws<InvalidOperationException>(() => new Tokens(secreto, "i", "a", 120));
}

public class ValidacionTests
{
    private static RegistroPeticion Ok(string? rol = null) =>
        new("  Maria.Perez@Example.com ", "Clave-Segura-2026", " María Pérez ", "guayaquil", rol);

    [Fact]
    public void RegistroValido_NormalizaCorreoYNombre()
    {
        var (v, e400, e422) = Validacion.Registro(Ok());
        Assert.Empty(e400);
        Assert.Empty(e422);
        Assert.Equal("maria.perez@example.com", v!.Correo);
        Assert.Equal("María Pérez", v.Nombre);
    }

    [Fact]
    public void RolCiudadanoExplicito_SeAcepta() => Assert.NotNull(Validacion.Registro(Ok("ciudadano")).Valido);

    [Fact]
    public void RolAutoridad_EsRechazadoCon422() =>
        Assert.Equal("rol", Assert.Single(Validacion.Registro(Ok("autoridad")).Errores422).Campo);

    [Fact]
    public void CiudadFueraDelEnum_Es422() =>
        Assert.Equal("ciudad", Assert.Single(Validacion.Registro(Ok() with { Ciudad = "quito" }).Errores422).Campo);

    [Fact]
    public void CamposFaltantesOMalFormados_Son400PorCampo()
    {
        var (v, e400, _) = Validacion.Registro(new RegistroPeticion("no-es-correo", "corta", "Al", null, null));
        Assert.Null(v);
        Assert.Equal(["correo", "password", "nombre", "ciudad"], e400.Select(e => e.Campo));
    }
}

public class IntentosTests
{
    private sealed class Reloj : TimeProvider
    {
        public DateTimeOffset Ahora = DateTimeOffset.UnixEpoch;
        public override DateTimeOffset GetUtcNow() => Ahora;
    }

    [Fact]
    public void TrasCincoFallos_SeBloqueaHastaQuePasaLaVentana()
    {
        var reloj = new Reloj();
        var i = new Intentos(reloj);
        for (var n = 0; n < Intentos.Maximo - 1; n++) i.Fallo("a@b.ec");
        Assert.False(i.Bloqueado("a@b.ec"));
        i.Fallo("a@b.ec");
        Assert.True(i.Bloqueado("a@b.ec"));
        Assert.False(i.Bloqueado("otro@b.ec"));

        reloj.Ahora += Intentos.Ventana;
        Assert.False(i.Bloqueado("a@b.ec"));
    }

    [Fact]
    public void LoginCorrecto_ReiniciaLosFallos()
    {
        var i = new Intentos(new Reloj());
        for (var n = 0; n < Intentos.Maximo - 1; n++) i.Fallo("a@b.ec");
        i.Exito("a@b.ec");
        i.Fallo("a@b.ec");
        Assert.False(i.Bloqueado("a@b.ec"));
    }
}
