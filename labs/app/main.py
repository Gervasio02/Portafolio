"""Laboratorios DataLab, DocFlow y CloudOps, y servicios de la portada."""

import hashlib
import json
import logging
import os
import secrets
import sqlite3
import time
from collections import defaultdict, deque
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from math import ceil
from pathlib import Path
from statistics import median
from typing import Annotated
from urllib.parse import urlsplit

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi import Path as Ruta
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from .administracion import PESO, registrar as registrar_administracion
from .data import ingest, clean, profile, hallazgos, export_csv, numeric, MAX_BYTES
from .documents import extract, extract_file, normalize_fields, validate
from .analitica import _origenes, registrar as registrar_analitica
from .red import ip_cliente, podar, vigentes
from .turnos import Descarga, Presupuesto, Turno
from .publico import registrar as registrar_publico
from .suscripciones import registrar as registrar_suscripciones
from .asistente_ia import registrar as registrar_ia

Ident = Annotated[int, Ruta(ge=1, le=2**53)]

# Topes por visitante. El contenedor tiene poco disco y es compartido: sin
# ellos, una sola persona podía llenarlo y dejar los laboratorios caídos.
CUPOS = {"datasets": 20, "documents": 50, "incidents": 50}
MAX_BYTES_PROPIOS = 40 * 1024 * 1024
MAX_BYTES_TOTALES = 400 * 1024 * 1024
MAX_INVITADOS = 2000
MAX_JSON = 256 * 1024
MAX_PUBLICO = 8 * 1024
FRIO_MS = 4000
ESPERA_SERVICIO = 25
NOMBRES_CAMPOS = {
    "text": "El texto",
    "reason": "El motivo",
    "decision": "La decisión",
    "description": "La descripción",
    "service": "El servicio",
    "consecutive_failures": "La cantidad de fallos",
    "operation": "La operación",
    "filename": "El nombre del archivo",
}
# Rutas que llama la portada desde otro origen; cada una valida el suyo.
DE_LA_PORTADA = {
    "/api/visitas",
    "/api/asistente/preguntas",
    "/api/asistente/ia",
    "/api/contacto",
    "/api/publico/medicion",
}


def explicar(error: dict) -> str:
    """Traduce un error de validación a una frase que se entienda."""
    campo = str(error["loc"][-1]) if error.get("loc") else ""
    nombre = NOMBRES_CAMPOS.get(campo, f"«{campo}»")
    tipo, ctx = error["type"], error.get("ctx", {})
    if tipo == "missing" or (tipo == "string_too_short" and ctx.get("min_length") == 1):
        return f"{nombre} es obligatorio."
    if tipo == "string_too_short":
        return f"{nombre} necesita al menos {ctx['min_length']} caracteres."
    if tipo == "string_too_long":
        return f"{nombre} admite hasta {ctx['max_length']} caracteres."
    if tipo in ("greater_than_equal", "less_than_equal"):
        return f"{nombre} debe ser {'como mínimo' if 'ge' in ctx else 'como máximo'} {ctx.get('ge', ctx.get('le'))}."
    if tipo == "json_invalid":
        return "El contenido enviado no es JSON válido."
    return f"{nombre} no tiene un valor válido."


class Invoice(BaseModel):
    text: str = Field(min_length=1, max_length=20000)


class Review(BaseModel):
    fields: dict
    decision: str = Field(pattern="^(approved|rejected)$")
    reason: str = Field(min_length=1, max_length=500)


class Incident(BaseModel):
    service: str = Field(min_length=1, max_length=40)
    description: str = Field(min_length=5, max_length=1000)


class AlertRule(BaseModel):
    enabled: bool = False
    consecutive_failures: int = Field(default=2, ge=1, le=10)


class DatasetQuery(BaseModel):
    group_by: str | None = Field(default=None, max_length=200)
    metric: str | None = Field(default=None, max_length=200)
    operation: str = Field(default="count", pattern="^(count|sum|average|median|min|max)$")
    equals: dict[str, str] = Field(default_factory=dict)


def configured_identities(production: bool) -> dict[str, str]:
    """Map opaque bearer tokens to stable, non-secret owner identifiers."""
    raw = os.getenv("LABS_USER_TOKENS", "")
    identities = {}
    if raw:
        try:
            parsed = json.loads(raw)
            if not isinstance(parsed, dict):
                raise ValueError
            for owner, token in parsed.items():
                if (
                    not isinstance(owner, str)
                    or not owner.strip()
                    or not isinstance(token, str)
                    or len(token) < 32
                ):
                    raise ValueError
                identities[token] = owner.strip()[:80]
        except (json.JSONDecodeError, ValueError) as error:
            raise RuntimeError(
                "LABS_USER_TOKENS debe ser un objeto JSON usuario:token con claves de 32+ caracteres"
            ) from error
    legacy = os.getenv("LABS_ACCESS_TOKEN", "")
    if legacy:
        if len(legacy) < 32:
            raise RuntimeError("LABS_ACCESS_TOKEN debe contener al menos 32 caracteres")
        identities[legacy] = "shared-legacy"
    guest_mode = os.getenv("LABS_GUEST_MODE", "off").lower() in ("on", "1", "true")
    if production and not guest_mode and (
        not identities or set(identities.values()) == {"shared-legacy"}
    ):
        raise RuntimeError(
            "Configura LABS_USER_TOKENS con identidades aisladas en producción"
        )
    return identities


def create_app(database=None, targets=None):  # noqa: C901 - fábrica única de la app
    database = database or os.getenv("LABS_DB", "data/labs.db")
    production = os.getenv("APP_ENV", "development").lower() == "production"
    identities = configured_identities(production)
    # Modo invitado: cada visitante recibe una identidad aislada y temporal,
    # sin registrarse. Sus datos se borran pasadas GUEST_TTL_HOURS horas.
    guest_mode = os.getenv("LABS_GUEST_MODE", "off").lower() in ("on", "1", "true")
    guest_ttl = timedelta(hours=float(os.getenv("GUEST_TTL_HOURS", "24")))
    guest_hits: dict[str, deque] = defaultdict(deque)
    write_hits: dict[str, deque] = defaultdict(deque)
    read_hits: dict[str, deque] = defaultdict(deque)
    # Uno a la vez en cada turno: es lo que aguantan 512 MB y un cuarto de CPU.
    turno_lectura = Turno(2, "Hay otro documento en proceso. Intenta de nuevo en unos segundos.", 5)
    turno_planilla = Turno(15, "Hay otra planilla en proceso. Intenta de nuevo en unos segundos.", 15)
    turno_consulta = Turno(10, "Hay muchas consultas en curso. Intenta de nuevo en unos segundos.", 5)
    subidas, descargas = Presupuesto(), Presupuesto()
    rate_limit = os.getenv("RATE_LIMIT", "on").lower() not in ("off", "0", "false")
    Path(database).parent.mkdir(parents=True, exist_ok=True)
    # /docs es una página propia (web/api.html): la de FastAPI carga scripts de
    # un CDN y la política de seguridad la dejaba en blanco.
    app = FastAPI(
        title="Laboratorios de Gervasio Torres",
        version="1.0.0",
        docs_url=None,
        redoc_url=None,
    )
    app.state.subidas, app.state.descargas = subidas, descargas
    app.state.turno_lectura = turno_lectura
    services = targets or {
        # La portada puede publicarse en otro servidor (GitHub Pages, Azure...).
        "portal": os.getenv(
            "PORTAL_URL", "https://gervasio.sbs"
        ),
        "taskflow": "https://taskflow-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/api/health",
        "reservaya": "https://reservaya-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/api/health",
        "tiendanova": "https://tiendanova-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/health",
        "snake": "https://snake-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/api/health",
        "interrogatorio": "https://interrogatorio-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/health",
        "bodeganet": "https://bodeganet-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/health",
        "flota": "https://flota-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/salud",
        "modernizador": "https://modernizador-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/health",
    }

    @contextmanager
    def db():
        connection = sqlite3.connect(database, timeout=5)
        connection.row_factory = sqlite3.Row
        try:
            with connection:
                yield connection
        finally:
            connection.close()

    with db() as connection:
        connection.executescript("""
        CREATE TABLE IF NOT EXISTS datasets(id INTEGER PRIMARY KEY, owner TEXT NOT NULL DEFAULT 'local-demo', name TEXT, payload TEXT);
        CREATE TABLE IF NOT EXISTS documents(id INTEGER PRIMARY KEY, owner TEXT NOT NULL DEFAULT 'local-demo', digest TEXT NOT NULL, payload TEXT, state TEXT, UNIQUE(owner,digest));
        CREATE TABLE IF NOT EXISTS decisions(id INTEGER PRIMARY KEY, document_id INTEGER, payload TEXT);
        CREATE TABLE IF NOT EXISTS checks(id INTEGER PRIMARY KEY, service TEXT, checked_at TEXT, success INTEGER, latency REAL, code INTEGER);
        CREATE TABLE IF NOT EXISTS check_runs(id INTEGER PRIMARY KEY, started_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS incidents(id INTEGER PRIMARY KEY, owner TEXT NOT NULL DEFAULT 'local-demo', service TEXT NOT NULL, description TEXT NOT NULL, source TEXT NOT NULL, created_at TEXT NOT NULL, resolved_at TEXT);
        CREATE TABLE IF NOT EXISTS alerts(owner TEXT NOT NULL DEFAULT 'local-demo', service TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0, consecutive_failures INTEGER NOT NULL DEFAULT 2, PRIMARY KEY(owner,service));
        CREATE TABLE IF NOT EXISTS guests(token_hash TEXT PRIMARY KEY, owner TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL);
        """)
        # Migrate the earlier single-user demonstration without losing its records.
        for table in ("datasets", "incidents"):
            columns = {
                row[1] for row in connection.execute(f"PRAGMA table_info({table})")
            }
            if "owner" not in columns:
                connection.execute(
                    f"ALTER TABLE {table} ADD COLUMN owner TEXT NOT NULL DEFAULT 'local-demo'"
                )
        document_sql = connection.execute(
            "SELECT sql FROM sqlite_master WHERE type='table' AND name='documents'"
        ).fetchone()[0]
        if (
            "owner"
            not in {
                row[1] for row in connection.execute("PRAGMA table_info(documents)")
            }
            or "digest TEXT UNIQUE" in document_sql
        ):
            connection.executescript("""
            ALTER TABLE documents RENAME TO documents_legacy;
            CREATE TABLE documents(id INTEGER PRIMARY KEY, owner TEXT NOT NULL DEFAULT 'local-demo', digest TEXT NOT NULL, payload TEXT, state TEXT, UNIQUE(owner,digest));
            INSERT INTO documents(id,owner,digest,payload,state) SELECT id,'local-demo',digest,payload,state FROM documents_legacy;
            DROP TABLE documents_legacy;
            """)
        alert_columns = {
            row[1] for row in connection.execute("PRAGMA table_info(alerts)")
        }
        if "owner" not in alert_columns:
            connection.executescript("""
            ALTER TABLE alerts RENAME TO alerts_legacy;
            CREATE TABLE alerts(owner TEXT NOT NULL DEFAULT 'local-demo', service TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0, consecutive_failures INTEGER NOT NULL DEFAULT 2, PRIMARY KEY(owner,service));
            INSERT INTO alerts(owner,service,enabled,consecutive_failures) SELECT 'local-demo',service,enabled,consecutive_failures FROM alerts_legacy;
            DROP TABLE alerts_legacy;
            """)
        owners = set(identities.values()) or {"local-demo"}
        connection.executemany(
            "INSERT OR IGNORE INTO alerts(owner,service) VALUES(?,?)",
            [(owner, name) for owner in owners for name in services],
        )

    @app.exception_handler(RequestValidationError)
    async def entrada_invalida(request: Request, error: RequestValidationError):
        frases = list(dict.fromkeys(explicar(e) for e in error.errors()))[:5]
        return JSONResponse({"detail": " ".join(frases)}, status_code=422)

    def allowed(store: dict, key: str, limit: int, window: float) -> bool:
        if not rate_limit:
            return True
        podar(store, window)
        queue = store[key]
        if vigentes(queue, window) >= limit:
            return False
        queue.append(time.monotonic())
        return True

    def guest_owner(supplied: str) -> str | None:
        if not guest_mode or not supplied.startswith("Bearer "):
            return None
        digest = hashlib.sha256(supplied[7:].encode()).hexdigest()
        limit = (datetime.now(timezone.utc) - guest_ttl).isoformat()
        with db() as connection:
            row = connection.execute(
                "SELECT owner FROM guests WHERE token_hash=? AND created_at>=?",
                (digest, limit),
            ).fetchone()
        return row[0] if row else None

    def purge_expired_guests(connection):
        limit = (datetime.now(timezone.utc) - guest_ttl).isoformat()
        expired = [
            row[0]
            for row in connection.execute(
                "SELECT owner FROM guests WHERE created_at<?", (limit,)
            )
        ]
        for owner in expired:
            delete_owner(connection, owner)
        return len(expired)

    def delete_owner(connection, owner):
        connection.execute(
            "DELETE FROM decisions WHERE document_id IN (SELECT id FROM documents WHERE owner=?)",
            (owner,),
        )
        for table in ("datasets", "documents", "incidents", "alerts", "guests"):
            connection.execute(f"DELETE FROM {table} WHERE owner=?", (owner,))

    def owned_bytes(connection, owner):
        return sum(
            connection.execute(
                f"SELECT COALESCE(SUM({PESO}(payload)),0) FROM {table} WHERE owner=?", (owner,)
            ).fetchone()[0]
            for table in ("datasets", "documents")
        )

    def used_bytes(connection):
        """Espacio ocupado de verdad: páginas del archivo menos las libres."""
        pages, free, size = (
            connection.execute(f"PRAGMA {name}").fetchone()[0]
            for name in ("page_count", "freelist_count", "page_size")
        )
        return (pages - free) * size

    def reserve(connection, table, owner, size=0):
        """Toma el bloqueo de escritura y comprueba el cupo del visitante."""
        connection.execute("BEGIN IMMEDIATE")
        used = connection.execute(
            f"SELECT COUNT(*) FROM {table} WHERE owner=?", (owner,)
        ).fetchone()[0]
        nombre = {"datasets": "conjuntos de datos", "documents": "facturas", "incidents": "incidentes"}[table]
        if used >= CUPOS[table]:
            raise HTTPException(409, f"Llegaste al tope de {CUPOS[table]} {nombre}. Borra alguno para seguir.")
        if size and owned_bytes(connection, owner) + size > MAX_BYTES_PROPIOS:
            raise HTTPException(409, "Tu espacio de prueba está lleno. Borra algún archivo para seguir.")
        if size and used_bytes(connection) + size > MAX_BYTES_TOTALES:
            purge_expired_guests(connection)
            if used_bytes(connection) + size > MAX_BYTES_TOTALES:
                raise HTTPException(503, "El laboratorio está lleno en este momento. Intenta más tarde.")

    @app.middleware("http")
    async def boundaries(request: Request, call_next):
        request.state.owner = "local-demo"
        path = request.url.path
        writes = request.method not in ("GET", "HEAD", "OPTIONS")
        # Las rutas de la portada tienen su propio límite y responden con CORS.
        if writes and path not in DE_LA_PORTADA and not allowed(
            write_hits, ip_cliente(request), 60, 60
        ):
            return JSONResponse(
                {"detail": "Vas muy rápido: espera un minuto y vuelve a intentarlo."},
                status_code=429,
                headers={"Retry-After": "60"},
            )
        # Leer una planilla completa cuesta más que escribir una fila.
        if not writes and path.startswith(("/api/datasets", "/api/documents")) and not allowed(
            read_hits, ip_cliente(request), 120, 60
        ):
            return JSONResponse(
                {"detail": "Vas muy rápido: espera un minuto y vuelve a intentarlo."},
                status_code=429,
                headers={"Retry-After": "60"},
            )
        public = path == "/api/guest" or path in DE_LA_PORTADA or path.startswith(
            ("/api/panel/", "/api/publico/", "/api/suscripciones/")
        )
        if (
            request.url.path.startswith("/api/")
            and not public
            and (identities or guest_mode)
        ):
            supplied = request.headers.get("authorization", "")
            owner = next(
                (
                    owner
                    for token, owner in identities.items()
                    if secrets.compare_digest(supplied.encode(), f"Bearer {token}".encode())
                ),
                None,
            ) or guest_owner(supplied)
            if owner is None:
                return JSONResponse(
                    {"detail": "Tu sesión de prueba venció o la clave no es válida."},
                    status_code=401,
                    headers={"WWW-Authenticate": "Bearer"},
                )
            request.state.owner = owner
        if writes:
            if path not in DE_LA_PORTADA:
                origin = (request.headers.get("origin") or "").rstrip("/")
                propio = not origin or urlsplit(origin).netloc == request.headers.get("host")
                if not propio and not (path.startswith("/api/panel/") and origin in _origenes()):
                    return JSONResponse({"detail": "Origen no permitido"}, status_code=403)
            limite = (
                MAX_PUBLICO
                if public
                else MAX_BYTES
                if path in ("/api/datasets", "/api/documents/upload")
                else MAX_JSON
            )
            demasiado = JSONResponse(
                {"detail": "El archivo supera los 5 MB." if limite == MAX_BYTES else "Demasiado grande"},
                status_code=413,
            )
            declarado = request.headers.get("content-length", "")
            if declarado.isdigit() and int(declarado) > limite:
                return demasiado
            size = tomado = 0
            chunks = []
            try:
                async for chunk in request.stream():
                    size += len(chunk)
                    if size > limite:
                        return demasiado
                    # Muchas subidas a la vez no deben agotar la memoria. Las rutas
                    # públicas ya aceptan pocos KB: no compiten por ese espacio, así
                    # nadie deja sin servicio el formulario de contacto.
                    if not public and not subidas.tomar(len(chunk)):
                        return JSONResponse(
                            {"detail": "Hay muchos archivos subiendo a la vez. Intenta de nuevo en unos segundos."},
                            status_code=503,
                            headers={"Retry-After": "10"},
                        )
                    if not public:
                        tomado += len(chunk)
                    chunks.append(chunk)
                request._body = b"".join(chunks)
                chunks.clear()
                response = await call_next(request)
            finally:
                subidas.soltar(tomado)
        else:
            response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; "
            "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
        )
        if path.startswith("/api/") and not path.startswith("/api/publico/"):
            response.headers.setdefault("Cache-Control", "no-store")
        return response

    def load(table, ident, owner, columns="*"):
        with db() as connection:
            row = connection.execute(
                f"SELECT {columns} FROM {table} WHERE id=? AND owner=?", (ident, owner)
            ).fetchone()
        if row is None:
            raise HTTPException(404, "Registro no encontrado")
        return dict(row)

    @app.get("/health")
    def health():
        # El portal, en otro dominio, lee el código de estado: también el de error.
        abierta = {"Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"}
        try:
            with db() as connection:
                connection.execute("SELECT 1")
        except sqlite3.Error:
            logging.getLogger("labs").exception("La base de datos no responde")
            return JSONResponse({"status": "error"}, status_code=503, headers=abierta)
        return JSONResponse({"status": "ok"}, headers=abierta)

    # Analítica privada de la portada (ver app/analitica.py).
    almacen_portada = registrar_analitica(app, database, ip_cliente, allowed)
    # Contacto, disponibilidad medida por visitantes y métricas públicas.
    registrar_publico(app, almacen_portada, ip_cliente, allowed)
    registrar_ia(app, ip_cliente, allowed)
    registrar_suscripciones(app, almacen_portada, ip_cliente)
    registrar_administracion(
        app,
        db=db,
        almacen=almacen_portada,
        vigente_desde=lambda: (datetime.now(timezone.utc) - guest_ttl).isoformat(),
        borrar_visitante=delete_owner,
        purgar=purge_expired_guests,
        cupos={**CUPOS, "bytes": MAX_BYTES_PROPIOS, "bytes_totales": MAX_BYTES_TOTALES},
    )

    @app.get("/api/session")
    def session(request: Request):
        return {
            "owner": request.state.owner,
            "isolated": bool(identities) or guest_mode,
            "guest_mode": guest_mode,
        }

    @app.delete("/api/session")
    def forget(request: Request):
        """Borra todo lo que el visitante guardó en los tres laboratorios."""
        with db() as connection:
            delete_owner(connection, request.state.owner)
        return {"deleted": True}

    @app.post("/api/guest", status_code=201)
    def create_guest(request: Request):
        if not guest_mode:
            raise HTTPException(404, "El modo invitado no está activo")
        if not allowed(guest_hits, ip_cliente(request), 10, 3600):
            raise HTTPException(429, "Se abrieron muchas sesiones de prueba desde tu red. Vuelve a intentarlo en una hora.")
        token = secrets.token_urlsafe(32)
        owner = "invitado-" + secrets.token_hex(4)
        with db() as connection:
            purge_expired_guests(connection)
            if connection.execute("SELECT COUNT(*) FROM guests").fetchone()[0] >= MAX_INVITADOS:
                raise HTTPException(503, "Hay demasiadas sesiones abiertas. Intenta más tarde.")
            connection.execute(
                "INSERT INTO guests(token_hash,owner,created_at) VALUES(?,?,?)",
                (
                    hashlib.sha256(token.encode()).hexdigest(),
                    owner,
                    datetime.now(timezone.utc).isoformat(),
                ),
            )
            connection.executemany(
                "INSERT OR IGNORE INTO alerts(owner,service) VALUES(?,?)",
                [(owner, name) for name in services],
            )
        return {"token": token, "owner": owner, "expires_in_hours": guest_ttl.total_seconds() / 3600}

    def en_json(data) -> Descarga:
        texto = data if isinstance(data, str) else json.dumps(data, ensure_ascii=False)
        return Descarga(texto.encode(), descargas, media_type="application/json")

    def transmitir(ident, owner, status=200):
        """Envía una planilla guardada leyéndola de a trozos.

        Interpretarla completa costaba cientos de MB por petición. El texto
        guardado ya es JSON: solo se le antepone el id y el nombre.
        """
        name = load("datasets", ident, owner, "name")["name"]
        trozo = 256 * 1024

        def partes():
            yield (json.dumps({"id": ident, "name": name})[:-1] + ",").encode()
            inicio, largo = 1, None  # se salta la llave que abre el JSON
            while largo is None or inicio < largo:
                # Una conexión por trozo: una descarga lenta no bloquea la base.
                with db() as connection:
                    connection.execute("BEGIN")
                    # Un id borrado se puede reutilizar: se comprueba el dueño siempre.
                    if not connection.execute(
                        "SELECT 1 FROM datasets WHERE id=? AND owner=?", (ident, owner)
                    ).fetchone():
                        raise RuntimeError("La planilla se borró durante la descarga")
                    with connection.blobopen("datasets", "payload", ident, readonly=True) as blob:
                        if largo not in (None, len(blob)):
                            raise RuntimeError("La planilla cambió durante la descarga")
                        largo = len(blob)
                        blob.seek(inicio)
                        datos = blob.read(trozo)
                inicio += len(datos)
                yield datos

        return StreamingResponse(partes(), status_code=status, media_type="application/json")

    @app.post("/api/datasets", status_code=201)
    async def dataset(
        request: Request, filename: str = "datos.csv", drop_incomplete: bool = False
    ):
        content = await request.body()
        owner, name = request.state.owner, Path(filename).name[:120] or "datos.csv"

        def process():
            headers, source = ingest(content, filename)
            rows, report = clean(source, drop_incomplete)
            # Excel entrega números ya interpretados; en un CSV «1.500» es ambiguo.
            columns = profile(headers, rows, ambiguo=not filename.lower().endswith(".xlsx"))
            payload = {
                "headers": headers,
                "source": source,
                "rows": rows,
                "report": report,
                "profile": columns,
                "findings": hallazgos(columns, report),
            }
            text = json.dumps(payload, ensure_ascii=False)
            with db() as connection:
                reserve(connection, "datasets", owner, len(text.encode()))
                return connection.execute(
                    "INSERT INTO datasets(owner,name,payload) VALUES(?,?,?)",
                    (owner, name, text),
                ).lastrowid
        try:
            # En un hilo aparte: leer 5 MB no debe detener al resto.
            async with turno_planilla.tomar():
                ident = await run_in_threadpool(process)
        except ValueError as error:
            raise HTTPException(422, str(error))
        return await run_in_threadpool(transmitir, ident, owner, 201)

    @app.get("/api/datasets")
    def datasets(request: Request):
        with db() as connection:
            return [
                dict(row)
                for row in connection.execute(
                    "SELECT id,name FROM datasets WHERE owner=? ORDER BY id DESC LIMIT 100",
                    (request.state.owner,),
                )
            ]

    @app.get("/api/datasets/{ident}")
    def get_dataset(ident: Ident, request: Request):
        return transmitir(ident, request.state.owner)

    @app.delete("/api/datasets/{ident}")
    def delete_dataset(ident: Ident, request: Request):
        load("datasets", ident, request.state.owner, "id")
        with db() as connection:
            connection.execute(
                "DELETE FROM datasets WHERE id=? AND owner=?", (ident, request.state.owner)
            )
        return {"id": ident, "deleted": True}

    @app.get("/api/datasets/{ident}/export")
    async def export(ident: Ident, request: Request, excel: bool = False):
        """CSV estándar o, con ``excel=true``, listo para Excel en español."""

        def process():
            data = json.loads(load("datasets", ident, request.state.owner)["payload"])
            text = export_csv(data["headers"], data["rows"], ";" if excel else ",")
            return Descarga(
                ("\ufeff" + text if excel else text).encode(),
                descargas,
                media_type="text/csv; charset=utf-8",
                headers={"Content-Disposition": 'attachment; filename="resultado.csv"'},
            )

        async with turno_consulta.tomar():
            return await run_in_threadpool(process)

    @app.post("/api/datasets/{ident}/query")
    async def query_dataset(ident: Ident, query: DatasetQuery, request: Request):
        async with turno_consulta.tomar():
            return await run_in_threadpool(consultar, ident, query, request)

    def consultar(ident, query, request):
        data = json.loads(load("datasets", ident, request.state.owner)["payload"])
        headers, rows = data["headers"], data["rows"]
        if any(name not in headers for name in query.equals) or (
            query.group_by and query.group_by not in headers
        ):
            raise HTTPException(422, "Columna de filtro o agrupación inválida")
        if query.operation != "count" and (
            not query.metric or query.metric not in headers
        ):
            raise HTTPException(422, "Selecciona una columna métrica válida")
        indexes = {name: headers.index(name) for name in headers}
        # Los conjuntos anteriores a la detección de formato usan el simple.
        formats = {c["name"]: c.get("format") or "simple" for c in data["profile"]}
        filtered = [
            row
            for row in rows
            if all(row[indexes[name]] == value for name, value in query.equals.items())
        ]
        groups = {}
        for row in filtered:
            key = row[indexes[query.group_by]] if query.group_by else "Total"
            groups.setdefault(key, []).append(row)
        result = []
        for key, members in sorted(groups.items(), key=lambda item: item[0]):
            values = (
                []
                if query.operation == "count"
                else [
                    value
                    for row in members
                    if (value := numeric(row[indexes[query.metric]], formats[query.metric])) is not None
                ]
            )
            if query.operation == "count":
                value = len(members)
            elif not values:
                value = None
            elif query.operation == "sum":
                value = sum(values)
            elif query.operation == "average":
                value = sum(values) / len(values)
            elif query.operation == "median":
                value = median(values)
            elif query.operation == "min":
                value = min(values)
            else:
                value = max(values)
            result.append(
                {
                    "group": key,
                    "value": value,
                    "rows": len(members),
                    "numeric_values": len(values),
                }
            )
        return en_json({
            "dataset_id": ident,
            "operation": query.operation,
            "metric": query.metric,
            "group_by": query.group_by,
            "equals": query.equals,
            "filtered_rows": len(filtered),
            "results": result,
        })

    def repeated_folio(connection, owner, fields, ident=0):
        """Mismo proveedor y folio en otra factura: el error que se paga dos veces."""
        if not fields.get("rut") or not fields.get("folio"):
            return []
        for row in connection.execute(
            "SELECT id,payload FROM documents WHERE owner=? AND id<>? AND state<>'rejected'",
            (owner, ident),
        ):
            other = json.loads(row["payload"])["fields"]
            if (other.get("rut"), other.get("folio")) == (fields["rut"], fields["folio"]):
                return [f"Posible pago doble: el folio {fields['folio'][:40]} de este proveedor ya aparece en otra de tus facturas."]
        return []

    def save_document(owner, digest, payload):
        with db() as connection:
            reserve(connection, "documents", owner, len(payload["source"]))
            payload["issues"] = validate(payload["fields"]) + repeated_folio(
                connection, owner, payload["fields"]
            )
            try:
                ident = connection.execute(
                    "INSERT INTO documents(owner,digest,payload,state) VALUES(?,?,?,?)",
                    (owner, digest, json.dumps(payload), "review"),
                ).lastrowid
            except sqlite3.IntegrityError:
                raise HTTPException(409, "Ya subiste este mismo documento: búscalo en la lista de abajo.")
        return {"id": ident, "state": "review", **payload}

    @app.post("/api/documents", status_code=201)
    def document(data: Invoice, request: Request):
        return save_document(
            request.state.owner,
            hashlib.sha256(data.text.strip().encode()).hexdigest(),
            {
                "source": data.text,
                "fields": extract(data.text),
                "extraction": "reglas deterministas; sin OCR ni modelo",
            },
        )

    @app.post("/api/documents/upload", status_code=201)
    async def upload_document(request: Request, filename: str):
        content = await request.body()
        owner, name = request.state.owner, Path(filename).name[:120]

        def process():
            source, method = extract_file(content, name)
            return save_document(
                owner,
                hashlib.sha256(content).hexdigest(),
                {
                    "source": source,
                    "filename": name,
                    "fields": extract(source),
                    "extraction": method,
                },
            )

        try:
            if name.lower().endswith(".txt"):
                return await run_in_threadpool(process)
            # Se espera antes de ocupar un hilo: PDF y OCR van de a uno.
            async with turno_lectura.tomar():
                return await run_in_threadpool(process)
        except ValueError as error:
            raise HTTPException(422, str(error))

    @app.get("/api/documents")
    async def documents(request: Request):
        def process():
            with db() as connection:
                # Lo guardado ya es JSON: se une sin interpretarlo.
                return en_json("[" + ",".join(
                    json.dumps({"id": row["id"], "state": row["state"]})[:-1] + "," + row["payload"][1:]
                    for row in connection.execute(
                        "SELECT * FROM documents WHERE owner=? ORDER BY id DESC LIMIT 100",
                        (request.state.owner,),
                    )
                ) + "]")

        async with turno_consulta.tomar():
            return await run_in_threadpool(process)

    @app.get("/api/documents/{ident}")
    def get_document(ident: Ident, request: Request):
        row = load("documents", ident, request.state.owner)
        with db() as connection:
            audit = [
                json.loads(r[0])
                for r in connection.execute(
                    "SELECT payload FROM decisions WHERE document_id=? ORDER BY id",
                    (ident,),
                )
            ]
        return {
            "id": ident,
            "state": row["state"],
            **json.loads(row["payload"]),
            "decisions": audit,
        }

    @app.delete("/api/documents/{ident}")
    def delete_document(ident: Ident, request: Request):
        load("documents", ident, request.state.owner, "id")
        with db() as connection:
            connection.execute("DELETE FROM decisions WHERE document_id=?", (ident,))
            connection.execute(
                "DELETE FROM documents WHERE id=? AND owner=?", (ident, request.state.owner)
            )
        return {"id": ident, "deleted": True}

    @app.post("/api/documents/{ident}/review")
    def review(ident: Ident, data: Review, request: Request):
        allowed = {"supplier", "rut", "folio", "date", "net", "tax", "total"}
        if set(data.fields) != allowed or any(
            value is not None and not isinstance(value, (str, int))
            for value in data.fields.values()
        ):
            raise HTTPException(422, "Campos de factura inválidos")
        if any(
            not isinstance(data.fields[k], (str, type(None)))
            for k in ("supplier", "rut", "folio", "date")
        ):
            raise HTTPException(422, "Los identificadores y fecha deben ser texto")
        if any(isinstance(v, str) and len(v) > 200 for v in data.fields.values()):
            raise HTTPException(422, "Cada campo admite hasta 200 caracteres.")
        data.fields = normalize_fields(data.fields)
        with db() as connection:
            connection.execute("BEGIN IMMEDIATE")
            row = connection.execute(
                "SELECT * FROM documents WHERE id=? AND owner=?",
                (ident, request.state.owner),
            ).fetchone()
            if row is None:
                raise HTTPException(404, "Esa factura ya no existe.")
            if row["state"] != "review":
                raise HTTPException(409, "Esta factura ya tiene una decisión registrada.")
            issues = validate(data.fields) + repeated_folio(
                connection, request.state.owner, data.fields, ident
            )
            if data.decision == "approved" and issues:
                raise HTTPException(422, "No se puede aprobar. " + " ".join(issues))
            payload = json.loads(row["payload"])
            payload.update(fields=data.fields, issues=issues)
            connection.execute(
                "UPDATE documents SET payload=?,state=? WHERE id=?",
                (json.dumps(payload), data.decision, ident),
            )
            connection.execute(
                "INSERT INTO decisions(document_id,payload) VALUES(?,?)",
                (
                    ident,
                    json.dumps(
                        {
                            **data.model_dump(),
                            "at": datetime.now(timezone.utc).isoformat(),
                        }
                    ),
                ),
            )
        return get_document(ident, request)

    @app.get("/api/cloudops")
    def cloudops():
        with db() as connection:
            rows = [
                dict(row)
                for row in connection.execute(
                    "SELECT * FROM checks ORDER BY id DESC LIMIT 200"
                )
            ]
        summaries = []
        for name in services:
            samples = [row for row in rows if row["service"] == name]
            # Sin respuesta no hay latencia que medir: contaminaría el promedio.
            latencies = sorted(
                row["latency"] for row in samples if row["code"] is not None
            )
            successes = sum(row["success"] for row in samples)
            summaries.append(
                {
                    "service": name,
                    "sample_count": len(samples),
                    "successful_samples": successes,
                    "observed_success_percent": round(successes * 100 / len(samples), 2)
                    if samples
                    else None,
                    "average_latency_ms": round(sum(latencies) / len(latencies), 2)
                    if latencies
                    else None,
                    "median_latency_ms": round(median(latencies), 2)
                    if latencies
                    else None,
                    "p95_latency_ms": latencies[ceil(len(latencies) * 0.95) - 1]
                    if latencies
                    else None,
                    "cold_starts": sum(value >= FRIO_MS for value in latencies),
                    "last_check": samples[0]["checked_at"] if samples else None,
                    "last_success": bool(samples[0]["success"]) if samples else None,
                }
            )
        return {
            "services": services,
            "history": rows,
            "summary": summaries,
            "deployment": None,
            "version": None,
            "note": "Calculado con las últimas 200 comprobaciones hechas por visitantes. No es un monitoreo continuo.",
        }

    @app.get("/api/cloudops/incidents")
    def incidents(request: Request):
        with db() as connection:
            return [
                dict(row)
                for row in connection.execute(
                    "SELECT * FROM incidents WHERE owner=? ORDER BY id DESC LIMIT 100",
                    (request.state.owner,),
                )
            ]

    @app.post("/api/cloudops/incidents", status_code=201)
    def create_incident(data: Incident, request: Request):
        if data.service not in services:
            raise HTTPException(422, "Ese servicio no está en la lista.")
        with db() as connection:
            reserve(connection, "incidents", request.state.owner)
            ident = connection.execute(
                "INSERT INTO incidents(owner,service,description,source,created_at) VALUES(?,?,?,?,?)",
                (
                    request.state.owner,
                    data.service,
                    data.description,
                    "manual",
                    datetime.now(timezone.utc).isoformat(),
                ),
            ).lastrowid
        return {"id": ident}

    @app.post("/api/cloudops/incidents/{ident}/resolve")
    def resolve_incident(ident: Ident, request: Request):
        with db() as connection:
            cursor = connection.execute(
                "UPDATE incidents SET resolved_at=? WHERE id=? AND owner=? AND resolved_at IS NULL",
                (datetime.now(timezone.utc).isoformat(), ident, request.state.owner),
            )
            if not cursor.rowcount:
                raise HTTPException(409, "Ese incidente ya estaba resuelto o no existe.")
        return {"state": "resolved"}

    @app.get("/api/cloudops/alerts")
    def alert_rules(request: Request):
        with db() as connection:
            connection.executemany(
                "INSERT OR IGNORE INTO alerts(owner,service) VALUES(?,?)",
                [(request.state.owner, name) for name in services],
            )
            return [
                dict(row)
                for row in connection.execute(
                    "SELECT service,enabled,consecutive_failures FROM alerts WHERE owner=? ORDER BY service",
                    (request.state.owner,),
                )
            ]

    @app.put("/api/cloudops/alerts/{service}")
    def set_alert(service: str, data: AlertRule, request: Request):
        if service not in services:
            raise HTTPException(422, "Ese servicio no está en la lista.")
        with db() as connection:
            connection.execute(
                "INSERT INTO alerts(owner,service,enabled,consecutive_failures) VALUES(?,?,?,?) ON CONFLICT(owner,service) DO UPDATE SET enabled=excluded.enabled,consecutive_failures=excluded.consecutive_failures",
                (
                    request.state.owner,
                    service,
                    int(data.enabled),
                    data.consecutive_failures,
                ),
            )
        return {"service": service, **data.model_dump()}

    @app.post("/api/cloudops/check")
    def check(request: Request):
        with db() as connection:
            connection.execute("BEGIN IMMEDIATE")
            previous = connection.execute(
                "SELECT started_at FROM check_runs ORDER BY id DESC LIMIT 1"
            ).fetchone()
            elapsed = (
                (datetime.now(timezone.utc) - datetime.fromisoformat(previous[0])).total_seconds()
                if previous
                else 60
            )
            if elapsed < 60:
                espera = ceil(60 - elapsed)
                raise HTTPException(
                    429,
                    f"Alguien comprobó los servicios hace {int(elapsed)} segundos y ese es el resultado que ves. "
                    f"Podrás repetirlo en {espera} segundos.",
                    headers={"Retry-After": str(espera)},
                )
            connection.execute(
                "INSERT INTO check_runs(started_at) VALUES(?)",
                (datetime.now(timezone.utc).isoformat(),),
            )
            connection.execute(
                "DELETE FROM check_runs WHERE id NOT IN (SELECT id FROM check_runs ORDER BY id DESC LIMIT 100)"
            )

        def probe(url):
            start = time.perf_counter()
            code = None
            try:
                # Las apps se apagan sin tráfico y tardan ~20 s en arrancar:
                # con menos espera, una app dormida parecería caída.
                code = httpx.get(url, timeout=ESPERA_SERVICIO, follow_redirects=False).status_code
            except httpx.HTTPError:
                pass
            return code, round((time.perf_counter() - start) * 1000, 2)

        with ThreadPoolExecutor(max_workers=max(1, len(services))) as pool:
            results = dict(zip(services, pool.map(probe, services.values())))
        for name, (code, latency) in results.items():
            with db() as connection:
                connection.execute(
                    "INSERT INTO checks(service,checked_at,success,latency,code) VALUES(?,?,?,?,?)",
                    (
                        name,
                        datetime.now(timezone.utc).isoformat(),
                        int(code is not None and 200 <= code < 300),
                        latency,
                        code,
                    ),
                )
                rule = connection.execute(
                    "SELECT * FROM alerts WHERE owner=? AND service=? AND enabled=1",
                    (request.state.owner, name),
                ).fetchone()
                if rule:
                    samples = connection.execute(
                        "SELECT success FROM checks WHERE service=? ORDER BY id DESC LIMIT ?",
                        (name, rule["consecutive_failures"]),
                    ).fetchall()
                    open_incident = connection.execute(
                        "SELECT id FROM incidents WHERE owner=? AND service=? AND source='alert' AND resolved_at IS NULL",
                        (request.state.owner, name),
                    ).fetchone()
                    if (
                        len(samples) == rule["consecutive_failures"]
                        and not any(row[0] for row in samples)
                        and not open_incident
                    ):
                        connection.execute(
                            "INSERT INTO incidents(owner,service,description,source,created_at) VALUES(?,?,?,?,?)",
                            (
                                request.state.owner,
                                name,
                                f"Alerta automática: {len(samples)} {'comprobación fallida' if len(samples) == 1 else 'comprobaciones seguidas fallidas'}. Causa por determinar.",
                                "alert",
                                datetime.now(timezone.utc).isoformat(),
                            ),
                        )
                connection.execute(
                    "DELETE FROM checks WHERE id NOT IN (SELECT id FROM checks ORDER BY id DESC LIMIT 5000)"
                )
        return cloudops()

    site = Path(__file__).parent.parent / "web"

    def pagina(status_code=200):
        return FileResponse(site / "index.html", status_code=status_code, headers={"Cache-Control": "no-cache"})

    @app.get("/docs", include_in_schema=False)
    def api_docs():
        return FileResponse(site / "api.html", headers={"Cache-Control": "no-cache"})

    app.mount("/web", StaticFiles(directory=site), name="web")

    @app.get("/", include_in_schema=False)
    def home():
        return pagina()

    @app.get("/{page}", include_in_schema=False)
    def page(page: str):
        return pagina(200 if page in ("datalab", "docflow", "cloudops", "admin") else 404)

    return app
