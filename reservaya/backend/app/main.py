import logging
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from starlette.middleware.gzip import GZipMiddleware
from starlette.staticfiles import StaticFiles

from .limits import RateLimiter
from .routes import admin, public, session
from .settings import Settings

log = logging.getLogger("uvicorn.error")

CSP = (
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; "
    "base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
)
# Swagger carga sus archivos desde jsDelivr y arranca con un script en línea.
DOCS_CSP = (
    "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
    "img-src 'self' data: https://fastapi.tiangolo.com; frame-ancestors 'none'"
)
FIELDS = {
    "email": "Correo",
    "password": "Contraseña",
    "name": "Nombre",
    "day": "Fecha",
    "start_day": "Desde",
    "end_day": "Hasta",
    "start": "Desde",
    "end": "Hasta",
    "hour": "Hora",
    "price": "Precio",
    "peak_percent": "Recargo de punta",
    "description": "Descripción",
    "reason": "Motivo",
    "customer_name": "Nombre",
    "customer_phone": "Teléfono",
}


def explain(error: dict) -> str:
    """Traduce el primer error de validación a una frase que sirva para corregir el dato."""
    context = error.get("ctx") or {}
    kind = error["type"]
    if kind == "value_error":
        return str(context.get("error", "Revisa los datos ingresados."))
    field = next((FIELDS[part] for part in reversed(error["loc"]) if part in FIELDS), None)
    if field is None:
        return "Revisa los datos ingresados."
    if kind == "missing":
        return f"{field}: falta completar este dato."
    if kind == "string_too_short":
        return f"{field}: usa al menos {context['min_length']} caracteres."
    if kind == "string_too_long":
        return f"{field}: usa como máximo {context['max_length']} caracteres."
    if kind == "greater_than_equal":
        return f"{field}: el mínimo es {context['ge']}."
    if kind == "less_than_equal":
        return f"{field}: el máximo es {context['le']}."
    return f"{field}: el formato no es válido."


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.load()
    if len(settings.jwt_secret.encode()) < 32:
        raise ValueError("JWT_SECRET debe tener al menos 32 bytes.")

    app = FastAPI(
        title="ReservaYa API",
        description="Reserva canchas en franjas de una hora en la zona America/Santiago.",
        version="1.1.0",
        docs_url="/api/docs",
        openapi_url="/api/openapi.json",
        redoc_url=None,
    )
    app.state.settings = settings
    app.state.sessions = sessionmaker(
        create_engine(settings.database_url, pool_pre_ping=True, connect_args={"connect_timeout": 10}),
        expire_on_commit=False,
    )
    app.state.limits = RateLimiter()

    @app.exception_handler(RequestValidationError)
    def invalid(request: Request, error: RequestValidationError) -> JSONResponse:
        # Sin `input`: repetiría la contraseña recibida en la respuesta.
        detail = [{key: item[key] for key in ("type", "loc", "msg")} for item in error.errors()]
        return JSONResponse({"detail": detail, "message": explain(error.errors()[0])}, 422)

    @app.exception_handler(Exception)
    def unexpected(request: Request, error: Exception) -> JSONResponse:
        return JSONResponse(
            {"detail": "Tuvimos un problema de nuestro lado. Prueba de nuevo en un momento."}, 500
        )

    @app.middleware("http")
    async def protect(request: Request, call_next):
        # La cookie ya es SameSite=Strict. Esto cubre además a otras apps del mismo dominio.
        if request.method not in {"GET", "HEAD", "OPTIONS"} and request.headers.get(
            "sec-fetch-site", "same-origin"
        ) not in {"same-origin", "none"}:
            return JSONResponse({"detail": "Solicitud rechazada: viene de otro sitio."}, 403)
        response = await call_next(request)
        path = request.url.path
        headers = response.headers
        headers["Content-Security-Policy"] = DOCS_CSP if path == "/api/docs" else CSP
        headers["X-Content-Type-Options"] = "nosniff"
        headers["X-Frame-Options"] = "DENY"
        headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        if settings.secure_cookies:
            headers["Strict-Transport-Security"] = "max-age=31536000"
        if path.startswith("/assets/") and response.status_code == 200:
            headers["Cache-Control"] = "public, max-age=31536000, immutable"
        else:
            headers["Cache-Control"] = "no-store" if path.startswith("/api") else "no-cache"
        return response

    app.add_middleware(GZipMiddleware, minimum_size=1000)
    for module in [session, public, admin]:
        app.include_router(module.router)

    site = Path(__file__).resolve().parent.parent / "public"
    if (site / "index.html").exists():
        app.mount("/assets", StaticFiles(directory=site / "assets"), name="assets")
        # Lista cerrada de archivos sueltos (ícono, robots.txt): nada de armar rutas con la URL.
        loose = {item.name: item for item in site.iterdir() if item.is_file()}

        @app.get("/{path:path}", include_in_schema=False)
        def frontend(path: str) -> FileResponse:
            if path == "api" or path.startswith("api/"):
                raise HTTPException(404, "Esa ruta no existe.")
            return FileResponse(loose.get(path, site / "index.html"))

    return app
