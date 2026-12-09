using System.Text;
using Riesgo.Api;
using Xunit;

namespace Riesgo.Tests;

public class RecalculoTests
{
    // Umbrales por defecto del proyecto: 25 mm/1 h, 80 mm/24 h, marea 2,4 m.
    private static Lluvia L(double mm24h, double mm1h = 0, double? marea = null) => new(mm1h, mm24h, marea, 25, 80, 2.4);

    [Fact]
    public void SinLluviaNiReportes_QuedaEnElNivelBase() =>
        Assert.Equal(Nivel.Amarillo, Recalculo.Calcular(Nivel.Amarillo, "inundacion", null, 0));

    [Theory]
    [InlineData(79.9, 0, Nivel.Verde)]     // bajo el umbral
    [InlineData(80, 0, Nivel.Amarillo)]    // umbral 24 h → +1
    [InlineData(10, 25, Nivel.Amarillo)]   // umbral 1 h → +1
    [InlineData(120, 0, Nivel.Naranja)]    // 1,5 × umbral → +2
    public void LluviaEnInundacion_SubeSegunUmbrales(double mm24h, double mm1h, Nivel esperado) =>
        Assert.Equal(esperado, Recalculo.Calcular(Nivel.Verde, "inundacion", L(mm24h, mm1h), 0));

    [Fact]
    public void LluviaMasMareaAlta_EnInundacion_SubeDos() =>
        Assert.Equal(Nivel.Naranja, Recalculo.Calcular(Nivel.Verde, "inundacion", L(96.4, marea: 2.63), 0));

    [Fact]
    public void SoloMareaAlta_EnInundacion_SubeUno() =>
        Assert.Equal(Nivel.Amarillo, Recalculo.Calcular(Nivel.Verde, "inundacion", L(10, marea: 2.5), 0));

    [Fact]
    public void Marea_NoAfectaAlDeslave() =>
        Assert.Equal(Nivel.Amarillo, Recalculo.Calcular(Nivel.Verde, "deslave", L(96.4, marea: 3), 0));

    [Fact]
    public void Lluvia_NoAfectaAlSocavon() =>
        Assert.Equal(Nivel.Verde, Recalculo.Calcular(Nivel.Verde, "socavon", L(200), 0));

    [Theory]
    [InlineData(1, Nivel.Amarillo)]
    [InlineData(2, Nivel.Amarillo)]
    [InlineData(3, Nivel.Naranja)]
    public void Reportes_SubenUnoODosNiveles(int reportes, Nivel esperado) =>
        Assert.Equal(esperado, Recalculo.Calcular(Nivel.Verde, "socavon", null, reportes));

    [Fact]
    public void LluviaYReportes_SeSumanConTopeEnRojo() =>
        Assert.Equal(Nivel.Rojo, Recalculo.Calcular(Nivel.Amarillo, "inundacion", L(200), 5));

    [Theory]
    [InlineData(Nivel.Amarillo, Nivel.Naranja, true)]
    [InlineData(Nivel.Verde, Nivel.Rojo, true)]
    [InlineData(Nivel.Naranja, Nivel.Rojo, true)]
    [InlineData(Nivel.Rojo, Nivel.Rojo, false)]      // no cambia
    [InlineData(Nivel.Verde, Nivel.Amarillo, false)] // sube pero no llega a naranja
    [InlineData(Nivel.Rojo, Nivel.Naranja, false)]   // baja
    public void DebePublicar_SoloSiSubeANaranjaORojo(Nivel anterior, Nivel nuevo, bool esperado) =>
        Assert.Equal(esperado, Recalculo.DebePublicar(anterior, nuevo));
}

public class EventosTests
{
    // Los ejemplos de docs/ejemplos/eventos son la fuente de verdad (docs/eventos.md §7).
    private static byte[] Ejemplo(string archivo)
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "docs", "ejemplos", "eventos"))) dir = dir.Parent;
        return File.ReadAllBytes(Path.Combine(dir!.FullName, "docs", "ejemplos", "eventos", archivo));
    }

    [Fact]
    public void LeeLluviaExtremaDeEjemplo()
    {
        var ev = Eventos.Leer(Ejemplo("lluvia_extrema.json"), "lluvia_extrema");
        Assert.Equal(Guid.Parse("0f8fad5b-d9cb-469f-a165-70867728950e"), ev.EventoId);
        var l = Assert.IsType<LluviaExtrema>(ev.Datos);
        Assert.Equal("guayaquil", l.Ciudad);
        Assert.Equal(new Lluvia(31.2, 96.4, 2.63, 25, 80, 2.4), l.Lluvia);
    }

    [Fact]
    public void LeeLluviaSinCosta_ConMareaNula()
    {
        var l = Assert.IsType<LluviaExtrema>(Eventos.Leer(Ejemplo("lluvia_extrema_sin_costa.json"), "lluvia_extrema").Datos);
        Assert.Equal("santo-domingo", l.Ciudad);
        Assert.Null(l.Lluvia.MareaM);
    }

    [Theory]
    [InlineData("reporte_confirmado.json")]
    [InlineData("reporte_confirmado_por_autoridad.json")]
    public void LeeReporteConfirmadoDeEjemplo(string archivo)
    {
        var r = Assert.IsType<ReporteConfirmado>(Eventos.Leer(Ejemplo(archivo), "reporte_confirmado").Datos);
        Assert.Contains(r.TipoRiesgo, Capas.Tipos);
        Assert.InRange(r.Lat, -5.2, 1.5);
    }

    [Fact]
    public void CamposDesconocidosYVersionMayor_SeAceptan()
    {
        var json = Encoding.UTF8.GetString(Ejemplo("lluvia_extrema.json"))
            .Replace("\"version\": 1", "\"version\": 2, \"campo_nuevo\": {\"x\": 1}");
        Assert.Equal(2, Eventos.Leer(Encoding.UTF8.GetBytes(json), "lluvia_extrema").Version);
    }

    [Theory]
    [InlineData("no es json")]
    [InlineData("{}")]
    [InlineData("""{"evento_id":"0f8fad5b-d9cb-469f-a165-70867728950e","tipo":"lluvia_extrema","version":1,"ocurrido_en":"2026-12-08T14:35:02.418Z","datos":{"ciudad":"quito"}}""")]
    [InlineData("""{"evento_id":"0f8fad5b-d9cb-469f-a165-70867728950e","tipo":"lluvia_extrema","version":1,"ocurrido_en":"2026-12-08T14:35:02.418Z","datos":{"ciudad":"guayaquil","lluvia_mm_24h":"mucho"}}""")]
    public void MensajesInvalidos_LanzanFormatException(string json) =>
        Assert.Throws<FormatException>(() => Eventos.Leer(Encoding.UTF8.GetBytes(json), "lluvia_extrema"));

    [Fact]
    public void TipoDeOtraCola_SeRechaza() =>
        Assert.Throws<FormatException>(() => Eventos.Leer(Ejemplo("lluvia_extrema.json"), "reporte_confirmado"));
}
