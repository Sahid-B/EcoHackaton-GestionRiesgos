using System.Globalization;
using System.Text.Json;
using Microsoft.AspNetCore.Diagnostics;
using Npgsql;
using Usuarios.Api;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.UseUrls($"http://0.0.0.0:{Environment.GetEnvironmentVariable("PUERTO_USUARIOS") ?? "5002"}");

static string Requerida(string nombre) =>
    Environment.GetEnvironmentVariable(nombre) ?? throw new InvalidOperationException($"Falta la variable {nombre}.");

builder.Services.AddSingleton(NpgsqlDataSource.Create(Requerida("USUARIOS_CONNECTION_STRING")));
builder.Services.AddSingleton<RepositorioUsuarios>();
builder.Services.AddSingleton(new Tokens(
    Requerida("JWT_SECRETO"),
    Environment.GetEnvironmentVariable("JWT_EMISOR") ?? "alertabarrio-usuarios",
    Environment.GetEnvironmentVariable("JWT_AUDIENCIA") ?? "alertabarrio-api",
    int.Parse(Environment.GetEnvironmentVariable("JWT_MINUTOS_EXPIRACION") ?? "120", CultureInfo.InvariantCulture)));
builder.Services.AddSingleton(new Intentos(TimeProvider.System));

var app = builder.Build();
app.Services.GetRequiredService<Tokens>(); // falla al arrancar, no en el primer login, si JWT_SECRETO es inválido

// Hash de relleno: el login tarda lo mismo exista o no el correo (no revela qué correos están registrados).
var hashRelleno = Contrasenas.Hashear(Guid.NewGuid().ToString());

// Nunca se devuelve el stack trace ni el SQL (docs/api.md §4.2).
app.UseExceptionHandler(e => e.Run(async ctx =>
{
    app.Logger.LogError(ctx.Features.Get<IExceptionHandlerFeature>()?.Error, "Error no previsto en {Ruta}", ctx.Request.Path);
    await Problema(500, "error_interno", "Error interno", "Ocurrió un error inesperado. Intenta de nuevo.", ctx.Request.Path)
        .ExecuteAsync(ctx);
}));

app.MapGet("/salud", () => new { estado = "ok", servicio = "usuarios-net", version = "1.0.0" });

app.MapPost("/auth/registro", async (HttpContext ctx, RepositorioUsuarios repo, Tokens tokens, CancellationToken ct) =>
{
    var p = await LeerCuerpo<RegistroPeticion>(ctx.Request, ct);
    if (p is null) return CuerpoInvalido(ctx.Request.Path);

    var (valido, e400, e422) = Validacion.Registro(p);
    if (e400.Count > 0)
        return Problema(400, "solicitud_invalida", "Solicitud inválida", "Revisa los datos del registro.", ctx.Request.Path, e400);
    if (e422.Count > 0)
        return Problema(422, "valor_no_aceptable", "No procesable", "Algún valor no está permitido.", ctx.Request.Path, e422);

    var usuario = await repo.CrearAsync(valido!.Correo, Contrasenas.Hashear(valido.Password), valido.Nombre, valido.Ciudad, ct);
    if (usuario is null)
        return Problema(409, "correo_duplicado", "Conflicto", $"Ya existe una cuenta con el correo {valido.Correo}.", ctx.Request.Path);

    return Sesion(ctx, tokens, usuario, StatusCodes.Status201Created);
});

app.MapPost("/auth/login", async (HttpContext ctx, RepositorioUsuarios repo, Tokens tokens, Intentos intentos, CancellationToken ct) =>
{
    var p = await LeerCuerpo<LoginPeticion>(ctx.Request, ct);
    if (p is null) return CuerpoInvalido(ctx.Request.Path);

    var faltan = new List<ErrorCampo>();
    if (string.IsNullOrWhiteSpace(p.Correo)) faltan.Add(new("correo", "Es obligatorio."));
    if (string.IsNullOrEmpty(p.Password)) faltan.Add(new("password", "Es obligatorio."));
    if (faltan.Count > 0)
        return Problema(400, "solicitud_invalida", "Solicitud inválida", "Faltan el correo o la contraseña.", ctx.Request.Path, faltan);

    var correo = Validacion.NormalizarCorreo(p.Correo!);
    if (intentos.Bloqueado(correo))
        return Problema(429, "demasiadas_peticiones", "Demasiadas peticiones",
            "Demasiados intentos fallidos. Espera unos minutos e inténtalo de nuevo.", ctx.Request.Path);

    var usuario = await repo.BuscarPorCorreoAsync(correo, ct);
    var correcta = Contrasenas.Verificar(p.Password!, usuario?.PasswordHash ?? hashRelleno) && usuario is not null;
    if (!correcta)
    {
        intentos.Fallo(correo);
        return Problema(401, "credenciales_invalidas", "No autenticado", "Correo o contraseña incorrectos.", ctx.Request.Path);
    }

    intentos.Exito(correo);
    return Sesion(ctx, tokens, usuario!, StatusCodes.Status200OK);
});

app.Run();

static async Task<T?> LeerCuerpo<T>(HttpRequest req, CancellationToken ct) where T : class
{
    if (!req.HasJsonContentType()) return null;
    try { return await req.ReadFromJsonAsync<T>(ct); }
    catch (JsonException) { return null; }
}

static IResult CuerpoInvalido(string ruta) =>
    Problema(400, "solicitud_invalida", "Solicitud inválida", "El cuerpo debe ser un JSON válido.", ruta);

static IResult Sesion(HttpContext ctx, Tokens tokens, Usuario u, int status)
{
    var (token, expira) = tokens.Emitir(u.UsuarioId, u.Correo, u.Rol);
    ctx.Response.Headers.CacheControl = "no-store"; // la respuesta lleva un token
    return Results.Json(new
    {
        token,
        tipo_token = "Bearer",
        expira_en = Iso(expira),
        usuario = new
        {
            usuario_id = u.UsuarioId, correo = u.Correo, nombre = u.Nombre,
            ciudad = u.Ciudad, rol = u.Rol, creado_en = Iso(u.CreadoEn),
        },
    }, statusCode: status);
}

static string Iso(DateTime t) =>
    t.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture);

static IResult Problema(int status, string codigo, string titulo, string detalle, string instancia, List<ErrorCampo>? errores = null) =>
    Results.Json(new
    {
        type = $"https://alertabarrio.ec/errores/{codigo}",
        title = titulo,
        status,
        detail = detalle,
        instance = instancia,
        codigo,
        ocurrido_en = Iso(DateTime.UtcNow),
        errores = errores?.Select(e => new { campo = e.Campo, mensaje = e.Mensaje }),
    }, contentType: "application/problem+json", statusCode: status);
