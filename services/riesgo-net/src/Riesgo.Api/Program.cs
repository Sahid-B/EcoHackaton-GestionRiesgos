using System.Globalization;
using Microsoft.AspNetCore.Diagnostics;
using NetTopologySuite.Geometries;
using Npgsql;
using Riesgo.Api;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls($"http://0.0.0.0:{Environment.GetEnvironmentVariable("PUERTO_RIESGO") ?? "5001"}");

var cadena = Environment.GetEnvironmentVariable("RIESGO_CONNECTION_STRING")
    ?? throw new InvalidOperationException("Falta la variable RIESGO_CONNECTION_STRING.");
var fuente = new NpgsqlDataSourceBuilder(cadena);
fuente.UseNetTopologySuite();
builder.Services.AddSingleton(fuente.Build());
builder.Services.AddSingleton<RepositorioRiesgo>();

var app = builder.Build();

// Nunca se devuelve el stack trace ni el SQL (docs/api.md §4.2).
app.UseExceptionHandler(e => e.Run(async ctx =>
{
    var ex = ctx.Features.Get<IExceptionHandlerFeature>()?.Error;
    app.Logger.LogError(ex, "Error no previsto en {Ruta}", ctx.Request.Path);
    await Problema(500, "error_interno", "Error interno", "Ocurrió un error inesperado. Intenta de nuevo.", ctx.Request.Path)
        .ExecuteAsync(ctx);
}));

app.MapGet("/salud", () => new { estado = "ok", servicio = "riesgo-net", version = "1.0.0" });

app.MapGet("/riesgo", async (HttpRequest req, RepositorioRiesgo repo, CancellationToken ct) =>
{
    var (resultado, lat, lon, errores) = Coordenada.Validar(req.Query["lat"], req.Query["lon"]);
    if (resultado == Coordenada.Resultado.Invalida)
        return Problema(400, "solicitud_invalida", "Solicitud inválida", "Revisa los parámetros lat y lon.", req.Path,
            errores.Select(e => new { campo = e.Campo, mensaje = e.Mensaje }));
    if (resultado == Coordenada.Resultado.FueraDeCobertura)
        return Problema(422, "fuera_de_cobertura", "No procesable", "La ubicación está fuera de las ciudades que cubre el servicio.", req.Path);

    var punto = new Point(lon, lat) { SRID = 4326 };
    var zonas = await repo.ZonasEnAsync(punto, ct);
    var velocidad = await repo.VelocidadHundimientoAsync(punto, ct);
    var seguro = await repo.PuntoSeguroMasCercanoAsync(punto, ct);
    var ev = Semaforo.Evaluar(zonas, velocidad);

    return Results.Json(new
    {
        nivel = ev.Nivel.ToString().ToLowerInvariant(),
        tipo_riesgo = ev.TipoRiesgo,
        mensaje = ev.Mensaje,
        zona = ev.Zona is null ? null : new { zona_id = ev.Zona.ZonaId, nombre = ev.Zona.Nombre, ciudad = ev.Zona.Ciudad },
        punto = new { lat, lon },
        punto_seguro = seguro is null ? null : new
        {
            punto_seguro_id = seguro.PuntoSeguroId, nombre = seguro.Nombre, tipo = seguro.Tipo,
            lat = seguro.Lat, lon = seguro.Lon, distancia_m = seguro.DistanciaM,
        },
        factores = new
        {
            // shortcut: lluvia, marea y reportes aún no se guardan; llegan con los consumidores de BACK-005 (#10).
            lluvia_mm_24h = (double?)null,
            marea_m = (double?)null,
            velocidad_mm_ano = velocidad,
            reportes_confirmados_24h = 0,
        },
        actualizado_en = Iso(ev.Zona?.ActualizadoEn ?? DateTime.UtcNow),
    });
});

// Ruta literal del issue #9; el Gateway la publica como /api/riesgo/capas/... (docs/api.md §1.3).
app.MapGet("/capas/{ciudad}/{tipo}", async (string ciudad, string tipo, HttpRequest req, RepositorioRiesgo repo, CancellationToken ct) =>
{
    var (niveles, errores) = Capas.Validar(ciudad, tipo, req.Query["nivel_minimo"]);
    if (errores.Count > 0)
        return Problema(422, "valor_no_aceptable", "No procesable", "La ciudad, el tipo de riesgo o el nivel no son válidos.", req.Path,
            errores.Select(e => new { campo = e.Campo, mensaje = e.Mensaje }));

    return Results.Text(await repo.CapaGeoJsonAsync(ciudad, tipo, niveles, ct), "application/geo+json");
});

app.Run();

static string Iso(DateTime t) =>
    t.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture);

static IResult Problema(int status, string codigo, string titulo, string detalle, string instancia, object? errores = null) =>
    Results.Json(new
    {
        type = $"https://alertabarrio.ec/errores/{codigo}",
        title = titulo,
        status,
        detail = detalle,
        instance = instancia,
        codigo,
        ocurrido_en = Iso(DateTime.UtcNow),
        errores,
    }, contentType: "application/problem+json", statusCode: status);
