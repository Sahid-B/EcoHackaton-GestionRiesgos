using Riesgo.Api;
using Xunit;

namespace Riesgo.Tests;

public class SemaforoTests
{
    private static ZonaEncontrada Zona(string tipo, Nivel nivel) =>
        new(Guid.NewGuid(), $"Zona {tipo}", "guayaquil", tipo, nivel, DateTime.UtcNow);

    [Fact]
    public void SinZonasNiHundimiento_EsVerdeSinTipoNiZona()
    {
        var ev = Semaforo.Evaluar([], null);
        Assert.Equal(Nivel.Verde, ev.Nivel);
        Assert.Null(ev.TipoRiesgo);
        Assert.Null(ev.Zona);
        Assert.Equal("No hay riesgo detectado en tu ubicación.", ev.Mensaje);
    }

    [Fact]
    public void ZonaVerde_DevuelveLaZonaPeroTipoNulo()
    {
        var ev = Semaforo.Evaluar([Zona("inundacion", Nivel.Verde)], null);
        Assert.Equal(Nivel.Verde, ev.Nivel);
        Assert.Null(ev.TipoRiesgo);
        Assert.NotNull(ev.Zona);
    }

    [Fact]
    public void VariasZonas_GanaLaDeMayorNivel()
    {
        var roja = Zona("inundacion", Nivel.Rojo);
        var ev = Semaforo.Evaluar([Zona("deslave", Nivel.Amarillo), roja, Zona("socavon", Nivel.Naranja)], null);
        Assert.Equal(Nivel.Rojo, ev.Nivel);
        Assert.Equal("inundacion", ev.TipoRiesgo);
        Assert.Same(roja, ev.Zona);
    }

    [Fact]
    public void EmpateDeNivel_DesempataPorTipoDeFormaEstable()
    {
        var a = Semaforo.Evaluar([Zona("socavon", Nivel.Naranja), Zona("deslave", Nivel.Naranja)], null);
        var b = Semaforo.Evaluar([Zona("deslave", Nivel.Naranja), Zona("socavon", Nivel.Naranja)], null);
        Assert.Equal("deslave", a.TipoRiesgo);
        Assert.Equal("deslave", b.TipoRiesgo);
    }

    [Theory]
    [InlineData(-25.0, Nivel.Naranja)]
    [InlineData(-20.0, Nivel.Naranja)]
    [InlineData(-19.9, Nivel.Amarillo)]
    [InlineData(-10.0, Nivel.Amarillo)]
    [InlineData(-9.9, Nivel.Verde)]
    [InlineData(3.0, Nivel.Verde)]
    public void Hundimiento_SubeElNivelSegunUmbrales(double velocidad, Nivel esperado)
    {
        var ev = Semaforo.Evaluar([], velocidad);
        Assert.Equal(esperado, ev.Nivel);
        Assert.Equal(esperado == Nivel.Verde ? null : "socavon", ev.TipoRiesgo);
    }

    [Fact]
    public void Hundimiento_NuncaBajaElNivelDeLaZona()
    {
        var ev = Semaforo.Evaluar([Zona("inundacion", Nivel.Rojo)], -30);
        Assert.Equal(Nivel.Rojo, ev.Nivel);
        Assert.Equal("inundacion", ev.TipoRiesgo);
    }

    [Fact]
    public void Hundimiento_SuperaAZonaDeMenorNivel()
    {
        var ev = Semaforo.Evaluar([Zona("inundacion", Nivel.Amarillo)], -22);
        Assert.Equal(Nivel.Naranja, ev.Nivel);
        Assert.Equal("socavon", ev.TipoRiesgo);
        Assert.NotNull(ev.Zona); // el punto sigue dentro de su zona
    }

    [Theory]
    [InlineData(Nivel.Amarillo, "deslave", "Hay peligro de deslave cerca de tu ubicación. Mantente atento a las alertas.")]
    [InlineData(Nivel.Naranja, "socavon", "El suelo se está hundiendo cerca de tu calle. Evita transitar por la zona y ubica tu punto seguro.")]
    [InlineData(Nivel.Rojo, "inundacion", "Tu sector puede inundarse. Sal de la zona y dirígete a tu punto seguro.")]
    public void Mensaje_CombinaCausaYAccion(Nivel nivel, string tipo, string esperado) =>
        Assert.Equal(esperado, Semaforo.Mensaje(nivel, tipo));
}

public class CoordenadaTests
{
    [Fact]
    public void Valida_TruncaASeisDecimales()
    {
        var (r, lat, lon, _) = Coordenada.Validar("-2.1709989", "-79.9223599");
        Assert.Equal(Coordenada.Resultado.Ok, r);
        Assert.Equal(-2.170998, lat);
        Assert.Equal(-79.922359, lon);
    }

    [Fact]
    public void FaltanOMalFormados_EsInvalidaConErroresPorCampo()
    {
        var (r, _, _, errores) = Coordenada.Validar(null, "abc");
        Assert.Equal(Coordenada.Resultado.Invalida, r);
        Assert.Equal(["lat", "lon"], errores.Select(e => e.Campo));
    }

    [Theory]
    [InlineData("NaN", "-79.9")]
    [InlineData("Infinity", "-79.9")]
    public void NoFinitos_SonInvalidos(string lat, string lon) =>
        Assert.Equal(Coordenada.Resultado.Invalida, Coordenada.Validar(lat, lon).Resultado);

    [Theory]
    [InlineData("40.4", "-3.7")]   // Madrid
    [InlineData("-5.3", "-79.9")]  // al sur del rectángulo
    [InlineData("-0.9", "-90.3")]  // Galápagos
    public void FueraDelRectangulo_EsFueraDeCobertura(string lat, string lon) =>
        Assert.Equal(Coordenada.Resultado.FueraDeCobertura, Coordenada.Validar(lat, lon).Resultado);
}
