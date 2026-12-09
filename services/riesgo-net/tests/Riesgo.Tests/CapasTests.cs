using Riesgo.Api;
using Xunit;

namespace Riesgo.Tests;

public class CapasTests
{
    [Fact]
    public void SinNivelMinimo_IncluyeTodosLosNiveles()
    {
        var (niveles, errores) = Capas.Validar("guayaquil", "inundacion", null);
        Assert.Empty(errores);
        Assert.Equal(["verde", "amarillo", "naranja", "rojo"], niveles);
    }

    [Theory]
    [InlineData("naranja", new[] { "naranja", "rojo" })]
    [InlineData("rojo", new[] { "rojo" })]
    [InlineData("verde", new[] { "verde", "amarillo", "naranja", "rojo" })]
    public void NivelMinimo_FiltraDesdeEseNivel(string minimo, string[] esperado) =>
        Assert.Equal(esperado, Capas.Validar("santo-domingo", "socavon", minimo).Niveles);

    [Fact]
    public void ValoresFueraDelEnum_DevuelvenUnErrorPorCampo()
    {
        var (niveles, errores) = Capas.Validar("quito", "Socavón", "morado");
        Assert.Empty(niveles);
        Assert.Equal(["ciudad", "tipo", "nivel_minimo"], errores.Select(e => e.Campo));
    }
}
