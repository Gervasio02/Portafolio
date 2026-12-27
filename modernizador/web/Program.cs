using System.Text.Encodings.Web;
using System.Text.Unicode;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.Extensions.WebEncoders;
using Modernizador.Web;
using Modernizador.Web.Datos;

var builder = WebApplication.CreateBuilder(args);
builder.WebHost.ConfigureKestrel(servidor => servidor.AddServerHeader = false);

var limites = builder.Configuration.GetSection("Limites").Get<Limites>() ?? new();
var datos = Path.Combine(AppContext.BaseDirectory, "datos");
builder.Services.AddSingleton(limites);
builder.Services.AddSingleton(new CasosDeLaPagina(datos));
builder.Services.AddSingleton(Diagnostico.Leer(datos));
builder.Services.AddSingleton<Motores>();
builder.Services.AddRazorPages();
builder.Services.AddRouting(opciones => opciones.LowercaseUrls = true);
// Acentos y eñes tal cual en el HTML, en vez de entidades numéricas.
builder.Services.Configure<WebEncoderOptions>(opciones => opciones.TextEncoderSettings = new TextEncoderSettings(UnicodeRanges.All));

// Solo cuentan las páginas que calculan. El resto es contenido fijo.
// Vale solo con ASPNETCORE_FORWARDEDHEADERS_ENABLED, que enciende la imagen. X-Forwarded-For se lee desde el final:
// se saltan los pasos internos de Azure y se toma la primera dirección pública. Lo anterior lo puede inventar el visitante.
builder.Services.PostConfigure<ForwardedHeadersOptions>(opciones =>
{
    opciones.ForwardLimit = null;
    opciones.KnownProxies.Clear();
    opciones.KnownIPNetworks.Clear();
    foreach (var interna in new[] { "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12", "192.168.0.0/16", "::1/128", "fc00::/7", "fe80::/10" })
        opciones.KnownIPNetworks.Add(System.Net.IPNetwork.Parse(interna));
});
builder.Services.AddRateLimiter(opciones =>
{
    opciones.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    opciones.OnRejected = (contexto, _) =>
    {
        contexto.HttpContext.Response.Headers.RetryAfter = "60";
        return ValueTask.CompletedTask;
    };
    opciones.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(http =>
        limites.CalculosPorMinuto > 0 && http.Request.Path.Value?.TrimEnd('/').ToLowerInvariant() is "/comparar" or "/romper" or "/gradual"
            ? RateLimitPartition.GetFixedWindowLimiter(http.Connection.RemoteIpAddress?.ToString() ?? "local",
                _ => new() { PermitLimit = limites.CalculosPorMinuto, Window = TimeSpan.FromMinutes(1) })
            : RateLimitPartition.GetNoLimiter("libre"));
});

var app = builder.Build();

// Prepara los motores al partir, no con la primera visita.
app.Services.GetRequiredService<Motores>();

if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/estado/500");
    app.UseHsts();
}

app.Use(async (contexto, siguiente) =>
{
    var cabeceras = contexto.Response.Headers;
    cabeceras.XContentTypeOptions = "nosniff";
    cabeceras["Referrer-Policy"] = "strict-origin-when-cross-origin";
    cabeceras.XFrameOptions = "DENY";
    cabeceras.ContentSecurityPolicy =
        "default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self'; font-src 'self'; " +
        "form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
    await siguiente();
});
app.UseStatusCodePagesWithReExecute("/estado/{0}");
app.UseStaticFiles(new StaticFileOptions
{
    // Los enlaces llevan una huella (?v=...): si el archivo cambia, cambia la dirección.
    OnPrepareResponse = contexto =>
        contexto.Context.Response.Headers.CacheControl = contexto.Context.Request.Query.ContainsKey("v")
            ? "public, max-age=31536000, immutable"
            : "public, max-age=86400",
});
app.UseRouting();
app.UseRateLimiter();

// El portal consulta esta ruta desde otro origen para despertar la app. Es la única con CORS.
app.MapGet("/health", (HttpContext http) =>
{
    http.Response.Headers["Cross-Origin-Resource-Policy"] = "cross-origin";
    http.Response.Headers.AccessControlAllowOrigin = "*";
    http.Response.Headers.CacheControl = "no-store";
    return TypedResults.Ok(new { estado = "ok", servicio = "modernizador" });
});
app.MapRazorPages();
app.Run();
