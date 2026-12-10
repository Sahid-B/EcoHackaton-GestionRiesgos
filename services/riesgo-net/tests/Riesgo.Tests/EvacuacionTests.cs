using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using NetTopologySuite.Geometries;
using Riesgo.Api;
using Xunit;

public class EvacuacionTests
{
    private sealed class Fuente(bool conPunto = true) : IFuenteEvacuacion
    {
        public int Consultas;
        public Task<PuntoSeguro?> PuntoSeguroMasCercanoAsync(Point p, CancellationToken ct) { Consultas++; return Task.FromResult(conPunto ? new PuntoSeguro(Guid.NewGuid(), "Escuela", "escuela", -2.16, -79.91, 500) : null); }
        public Task<string> CiudadPuntoSeguroAsync(Guid id, CancellationToken ct) => Task.FromResult("guayaquil");
        public Task<string> ZonasRojasAsync(CancellationToken ct) => Task.FromResult("{\"type\":\"FeatureCollection\",\"features\":[]}");
    }
    private sealed class Servidor(Func<HttpRequestMessage, Task<HttpResponseMessage>> responder) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage req, CancellationToken ct) => responder(req);
    }
    private static HttpResponseMessage Json(string texto, HttpStatusCode estado = HttpStatusCode.OK) => new(estado) { Content = new StringContent(texto, Encoding.UTF8, "application/json") };
    private static HttpRequest Peticion(string query) { var ctx = new DefaultHttpContext(); ctx.Request.Path = "/riesgo/ruta-evacuacion"; ctx.Request.QueryString = new QueryString(query); return ctx.Request; }
    private static ServicioEvacuacion Servicio(Func<HttpRequestMessage, Task<HttpResponseMessage>> fn) => new(new HttpClient(new Servidor(fn)), new ConfigurationBuilder().Build());

    [Theory]
    [InlineData("?lat=-2.17&lon=-79.92", 404)]
    [InlineData("?lat=x&lon=-79.92", 400)]
    [InlineData("?lat=8&lon=-79.92", 422)]
    public async Task ValidaCoordenadasYPuntoSinLlamarAlRuteador(string query, int status)
    {
        var resultado = await EndpointsEvacuacion.Consultar(Peticion(query), new Fuente(false), Servicio(_ => throw new Exception("No debe pedir HTTP")), default);
        Assert.Equal(status, ((IStatusCodeHttpResult)resultado).StatusCode);
        Assert.Equal("application/problem+json", ((IContentTypeHttpResult)resultado).ContentType);
    }

    [Fact]
    public async Task UsaSoloBloqueosConfirmadosYConservaGeoJson()
    {
        var servicio = Servicio(async req => {
            if (req.Method == HttpMethod.Get) return Json("""{"hay_mas":false,"items":[{"estado":"confirmado","categoria":"via_bloqueada","lat":-2.17,"lon":-79.92},{"estado":"pendiente","categoria":"via_bloqueada"},{"estado":"confirmado","categoria":"ayuda"}]}""");
            var datos = JsonNode.Parse(await req.Content!.ReadAsStringAsync())!;
            Assert.Single(datos["bloqueos"]!.AsArray());
            Assert.Equal("guayaquil", datos["ciudad"]!.GetValue<string>());
            return Json("""{"type":"Feature","geometry":{"type":"LineString","coordinates":[[-79.92,-2.17],[-79.91,-2.16]]},"properties":{"distancia_m":1000,"tiempo_estimado_min":13.3,"tramos_evitados":1}}""");
        });
        var resultado = await EndpointsEvacuacion.Consultar(Peticion("?lat=-2.17&lon=-79.92"), new Fuente(), servicio, default);
        Assert.Equal(200, ((IStatusCodeHttpResult)resultado).StatusCode);
        Assert.Equal("application/geo+json", ((IContentTypeHttpResult)resultado).ContentType);
        var ruta = (JsonNode)((IValueHttpResult)resultado).Value!;
        Assert.Contains("orientativa", ruta["properties"]!["advertencia"]!.GetValue<string>());
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(false, true)]
    public async Task DatosIncompletosORuteadorCaidoDevuelven422(bool truncados, bool caido)
    {
        var servicio = Servicio(req => {
            if (caido) throw new HttpRequestException();
            return Task.FromResult(Json($"{{\"hay_mas\":{truncados.ToString().ToLowerInvariant()},\"items\":[]}}"));
        });
        var resultado = await EndpointsEvacuacion.Consultar(Peticion("?lat=-2.17&lon=-79.92"), new Fuente(), servicio, default);
        Assert.Equal(422, ((IStatusCodeHttpResult)resultado).StatusCode);
    }
}
