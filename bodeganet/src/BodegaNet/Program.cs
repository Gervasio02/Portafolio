using System.Text.Encodings.Web;
using System.Text.Json.Serialization;
using System.Text.Unicode;
using System.Threading.RateLimiting;
using BodegaNet.Api;
using BodegaNet.Datos;
using BodegaNet.Dominio;
using BodegaNet.Servicios;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.WebEncoders;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AgregarBaseDatos();
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<IPasswordHasher<Usuario>, PasswordHasher<Usuario>>();
builder.Services.AddScoped<ServicioInventario>();
builder.Services.AddScoped<ConsultasInventario>();
builder.Services.AddScoped<ServicioUsuarios>();
builder.Services.AddScoped<ServicioCatalogo>();
builder.Services.AddScoped<RegistroActividad>();
builder.Services.AddSingleton<ServicioAcceso>();

builder.Services
    .AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(o =>
    {
        o.LoginPath = "/Login";
        o.LogoutPath = "/Salir";
        o.AccessDeniedPath = "/AccesoDenegado";
        o.Cookie.Name = "bodeganet.sesion";
        o.Cookie.HttpOnly = true;
        o.Cookie.SameSite = SameSiteMode.Lax;
        o.ExpireTimeSpan = TimeSpan.FromHours(8);
        o.SlidingExpiration = true;
        // La API responde 401/403 en vez de redirigir al formulario de login.
        o.Events.OnRedirectToLogin = ctx => ResponderOApi(ctx.HttpContext, ConMotivo(ctx.HttpContext, ctx.RedirectUri), StatusCodes.Status401Unauthorized);
        o.Events.OnRedirectToAccessDenied = ctx => ResponderOApi(ctx.HttpContext, ctx.RedirectUri, StatusCodes.Status403Forbidden);
        o.Events.OnValidatePrincipal = ValidacionSesion.ValidarAsync;
    });

builder.Services.AddAuthorizationBuilder()
    .SetFallbackPolicy(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build())
    .AddPolicy(Politicas.Mover, p => p.RequireRole(Roles.Administrador, Roles.Bodeguero))
    .AddPolicy(Politicas.Administrar, p => p.RequireRole(Roles.Administrador));

builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.OnRejected = (ctx, _) =>
    {
        ctx.HttpContext.Response.Headers.RetryAfter = "300";
        return ValueTask.CompletedTask;
    };
    // Frena la adivinación de claves y la creación masiva de espacios; ver la página no cuenta.
    o.AddPolicy(Politicas.Acceso, http =>
    {
        var limite = http.RequestServices.GetRequiredService<IConfiguration>().LimiteAcceso();
        return HttpMethods.IsPost(http.Request.Method) && limite > 0
            ? RateLimitPartition.GetFixedWindowLimiter(
                http.Connection.RemoteIpAddress?.ToString() ?? "local",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = limite, Window = TimeSpan.FromMinutes(5) })
            : RateLimitPartition.GetNoLimiter("libre");
    });
});

builder.Services.AddProblemDetails(o => o.CustomizeProblemDetails = ctx =>
    ctx.ProblemDetails.Detail ??= ctx.ProblemDetails.Status switch
    {
        400 => "La solicitud no es válida. Revisa el cuerpo JSON y los parámetros.",
        401 => "Inicia sesión con POST /api/sesion.",
        403 => "Tu rol no permite esta acción.",
        404 => "La ruta no existe.",
        405 => "La ruta no admite este método.",
        415 => "Envía el cuerpo como application/json.",
        429 => "Demasiados intentos de acceso. Espera cinco minutos.",
        500 => "Ocurrió un error inesperado y la operación no se guardó.",
        _ => null,
    });

builder.Services.AddRazorPages().AddMvcOptions(o =>
{
    var m = o.ModelBindingMessageProvider;
    m.SetValueMustNotBeNullAccessor(_ => "Este campo es obligatorio.");
    m.SetMissingBindRequiredValueAccessor(_ => "Este campo es obligatorio.");
    m.SetAttemptedValueIsInvalidAccessor((valor, _) => $"«{valor}» no es un valor válido.");
    m.SetNonPropertyAttemptedValueIsInvalidAccessor(valor => $"«{valor}» no es un valor válido.");
    m.SetUnknownValueIsInvalidAccessor(_ => "El valor no es válido.");
    m.SetNonPropertyUnknownValueIsInvalidAccessor(() => "El valor no es válido.");
    m.SetValueIsInvalidAccessor(valor => $"«{valor}» no es un valor válido.");
    m.SetValueMustBeANumberAccessor(_ => "Debe ser un número.");
    m.SetNonPropertyValueMustBeANumberAccessor(() => "Debe ser un número.");
    m.SetMissingKeyOrValueAccessor(() => "Este campo es obligatorio.");
    m.SetMissingRequestBodyRequiredValueAccessor(() => "Falta el cuerpo de la solicitud.");
});

builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddOpenApi();
// Acentos y eñes tal cual en el HTML, en vez de entidades numéricas.
builder.Services.Configure<WebEncoderOptions>(o => o.TextEncoderSettings = new TextEncoderSettings(UnicodeRanges.All));

var app = builder.Build();

var esApi = (HttpContext ctx) => ctx.Request.Path.StartsWithSegments("/api");
if (!app.Environment.IsDevelopment())
{
    app.UseWhen(ctx => !esApi(ctx), rama => rama.UseExceptionHandler("/Error"));
    app.UseWhen(esApi, rama => rama.UseExceptionHandler());
    app.UseHsts();
}

app.Use(async (ctx, next) =>
{
    var h = ctx.Response.Headers;
    h["X-Content-Type-Options"] = "nosniff";
    h["Referrer-Policy"] = "strict-origin-when-cross-origin";
    h["X-Frame-Options"] = "DENY";
    h["Content-Security-Policy"] =
        "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; " +
        "form-action 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'";
    await next();
});

// Las páginas explican el error con su propia vista; la API responde problem+json.
app.UseWhen(ctx => !esApi(ctx), rama => rama.UseStatusCodePagesWithReExecute("/Estado/{0}"));
app.UseWhen(esApi, rama => rama.UseStatusCodePages());

// La API usa la cookie de sesión: una página de otro sitio no puede escribir con ella.
app.Use(async (ctx, next) =>
{
    var origen = ctx.Request.Headers["Sec-Fetch-Site"].ToString();
    if (esApi(ctx) && !HttpMethods.IsGet(ctx.Request.Method) && origen is "cross-site" or "same-site")
    {
        await Results.Problem("La solicitud viene de otro sitio y no se ejecutó.", statusCode: StatusCodes.Status403Forbidden)
            .ExecuteAsync(ctx);
        return;
    }

    await next();
});

app.UseStaticFiles(new StaticFileOptions
{
    // Los enlaces llevan una huella (?v=...): si el archivo cambia, cambia la dirección.
    OnPrepareResponse = ctx =>
        ctx.Context.Response.Headers.CacheControl = ctx.Context.Request.Query.ContainsKey("v")
            ? "public, max-age=31536000, immutable"
            : "public, max-age=86400",
});
app.UseRouting();
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

// El portal consulta esta ruta desde otro origen para despertar la app y lee su código
// de estado. Es la única ruta con CORS: responde lo mismo a todos y no admite credenciales.
app.MapGet("/health", (HttpContext http) =>
{
    http.Response.Headers["Cross-Origin-Resource-Policy"] = "cross-origin";
    http.Response.Headers.AccessControlAllowOrigin = "*";
    http.Response.Headers.CacheControl = "no-store";
    return TypedResults.Ok(new { estado = "ok", servicio = "bodeganet" });
}).AllowAnonymous().ExcludeFromDescription();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi().AllowAnonymous();
}
app.MapearApi();
app.MapRazorPages();

await SemillaDemo.PrepararAsync(app.Services);
await app.RunAsync();

static Task ResponderOApi(HttpContext http, string destino, int estado)
{
    if (http.Request.Path.StartsWithSegments("/api"))
    {
        http.Response.StatusCode = estado;
    }
    else
    {
        http.Response.Redirect(destino);
    }

    return Task.CompletedTask;
}

// Le dice al login por qué se cerró la sesión, con un valor fijo que la página traduce.
static string ConMotivo(HttpContext http, string destino) =>
    http.Items[ValidacionSesion.Motivo] is string motivo
        ? destino + (destino.Contains('?') ? '&' : '?') + "motivo=" + motivo
        : destino;

public partial class Program;
