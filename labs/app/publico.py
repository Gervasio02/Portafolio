"""Rutas públicas para la portada (gervasio.sbs), sin datos personales.

- ``POST /api/contacto``: el formulario de contacto. Valida, limita por IP y
  guarda el mensaje; el panel privado lo muestra. Si existe el secreto
  ``CONTACTO_WEBHOOK`` (un webhook de Discord), además avisa ahí.
- ``POST /api/publico/medicion``: cuánto tardó una app en responder, medido
  por el navegador de un visitante. Así el historial de disponibilidad no
  despierta las apps por su cuenta (no genera costo extra en Azure).
- ``GET /api/publico/disponibilidad``: resumen de 30 días por servicio.
- ``GET /api/publico/metricas``: visitas agregadas de 30 días (sin sesiones,
  ubicaciones ni IP).
"""

from __future__ import annotations

import json
import os
import re
import time
import urllib.request
from collections import Counter, defaultdict, deque
from datetime import datetime, timedelta, timezone
from statistics import median

from fastapi import BackgroundTasks, FastAPI, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse, Response

from .analitica import ZONA, Almacen, _origenes, _proyecto, _texto
from .red import leer_json

SERVICIOS = {"taskflow", "reservaya", "tiendanova", "snake", "interrogatorio", "bodeganet", "labs", "flota", "modernizador"}
TIPOS_CONTACTO = {"empleo", "proyecto", "consulta"}
CORREO = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,190}\.[a-z]{2,24}$", re.I)
FRIO_MS = 4000


def resumir_disponibilidad(filas: list[dict], dias: int = 30, ahora: datetime | None = None) -> dict:
    """Agrupa las mediciones por servicio y día (hora de Chile)."""
    ahora = (ahora or datetime.now(timezone.utc)).astimezone(ZONA)
    hoy = ahora.date()
    por = defaultdict(lambda: defaultdict(list))
    for f in filas:
        dia = datetime.fromisoformat(f["creado"]).astimezone(ZONA).date()
        if (hoy - dia).days < dias:
            por[f["servicio"]][dia].append(f)
    servicios = {}
    for servicio, por_dia in sorted(por.items()):
        todas = [f for lista in por_dia.values() for f in lista]
        oks = [f for f in todas if f["ok"]]
        tiempos = [f["ms"] for f in oks if f["ms"] is not None]
        tibios = [m for m in tiempos if m < FRIO_MS]
        servicios[servicio] = {
            "mediciones": len(todas),
            "disponibilidad": round(100 * len(oks) / len(todas), 1),
            "mediana_ms": round(median(tibios)) if tibios else None,
            "arranques_en_frio": sum(1 for m in tiempos if m >= FRIO_MS),
            "dias": [
                {
                    "dia": (hoy - timedelta(days=i)).isoformat(),
                    "mediciones": len(por_dia.get(hoy - timedelta(days=i), [])),
                    "ok": sum(1 for f in por_dia.get(hoy - timedelta(days=i), []) if f["ok"]),
                }
                for i in range(dias - 1, -1, -1)
            ],
        }
    return {"generado": ahora.isoformat(timespec="seconds"), "dias": dias, "servicios": servicios}


def resumir_publico(eventos: list[dict], dias: int = 30, ahora: datetime | None = None) -> dict:
    """Solo agregados: nada que identifique a una persona o una sesión."""
    ahora = (ahora or datetime.now(timezone.utc)).astimezone(ZONA)
    hoy = ahora.date()
    vistas = []
    clics = []
    for e in eventos:
        dia = datetime.fromisoformat(e["creado"]).astimezone(ZONA).date()
        if (hoy - dia).days >= dias:
            continue
        (vistas if e["tipo"] == "vista" else clics if e["tipo"] == "clic" else []).append((dia, e))
    por_dia = Counter(d for d, _ in vistas)
    total = len(vistas) or 1
    dispositivos = Counter(e["dispositivo"] or "desconocido" for _, e in vistas)
    apps = Counter(_proyecto(e["destino"] or "") for _, e in clics)
    apps.pop("", None)
    return {
        "generado": ahora.isoformat(timespec="seconds"),
        "dias": dias,
        "vistas": len(vistas),
        "visitantes": len({e["sesion"] for _, e in vistas}),
        "por_dia": [
            {"dia": (hoy - timedelta(days=i)).isoformat(), "vistas": por_dia.get(hoy - timedelta(days=i), 0)}
            for i in range(dias - 1, -1, -1)
        ],
        "paginas": [
            {"ruta": r, "vistas": n}
            for r, n in Counter(e["ruta"] for _, e in vistas).most_common(8)
            if not r.startswith("/panel")
        ],
        "dispositivos": [{"tipo": k, "porcentaje": round(100 * v / total)} for k, v in dispositivos.most_common()],
        "apps": [{"app": k, "clics": v} for k, v in apps.most_common(8)],
    }


def avisar_discord(url: str, texto: str) -> None:
    datos = json.dumps({"content": texto[:1900], "allowed_mentions": {"parse": []}}).encode()
    solicitud = urllib.request.Request(url, data=datos, headers={"Content-Type": "application/json"})
    try:
        urllib.request.urlopen(solicitud, timeout=5).close()  # noqa: S310 - URL fija del secreto
    except Exception:  # noqa: BLE001 - el mensaje ya quedó guardado
        pass


def registrar(app: FastAPI, almacen: Almacen, ip_cliente, permitido) -> None:
    contacto_ip: dict[str, deque] = defaultdict(deque)
    intentos_ip: dict[str, deque] = defaultdict(deque)
    medicion_ip: dict[str, deque] = defaultdict(deque)
    cache: dict[str, tuple[float, dict]] = {}

    def cors(request: Request, respuesta: Response) -> Response:
        origen = (request.headers.get("origin") or "").rstrip("/")
        if origen in _origenes():
            respuesta.headers["Access-Control-Allow-Origin"] = origen
            respuesta.headers["Vary"] = "Origin"
            respuesta.headers["Access-Control-Allow-Headers"] = "Content-Type"
            respuesta.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
        return respuesta

    def exigir_origen(request: Request) -> None:
        if (request.headers.get("origin") or "").rstrip("/") not in _origenes():
            raise HTTPException(403, "Origen no permitido")

    def en_cache(clave: str, calcular) -> dict:
        guardado = cache.get(clave)
        if guardado and time.monotonic() - guardado[0] < 300:
            return guardado[1]
        datos = calcular()
        cache[clave] = (time.monotonic(), datos)
        return datos

    @app.options("/api/contacto", include_in_schema=False)
    @app.options("/api/publico/medicion", include_in_schema=False)
    @app.options("/api/publico/disponibilidad", include_in_schema=False)
    @app.options("/api/publico/metricas", include_in_schema=False)
    def preflight(request: Request):
        return cors(request, Response(status_code=204))

    @app.post("/api/contacto", tags=["portada"])
    async def contacto(request: Request, tareas: BackgroundTasks):
        exigir_origen(request)
        ip = ip_cliente(request)
        muchos = JSONResponse({"detail": "Ya recibí varios mensajes desde tu conexión. Escríbeme por correo."}, status_code=429)
        if not permitido(intentos_ip, ip, 40, 3600):
            return cors(request, muchos)
        datos = await leer_json(request, 6000)
        if _texto(datos.get("sitio_web"), 100):  # campo trampa para bots
            return cors(request, Response(status_code=204))
        nombre = _texto(datos.get("nombre"), 80)
        correo = _texto(datos.get("correo"), 254)
        tipo = _texto(datos.get("tipo"), 20)
        crudo = datos.get("mensaje") if isinstance(datos.get("mensaje"), str) else ""
        # Conserva los saltos de línea y limpia caracteres de control en cada línea.
        mensaje = "\n".join(_texto(linea, 3000) for linea in crudo[:3000].splitlines())
        errores = {}
        if len(nombre) < 2:
            errores["nombre"] = "Escribe tu nombre o el de tu empresa."
        if not CORREO.match(correo):
            errores["correo"] = "Revisa el correo: lo necesito para responderte."
        if tipo not in TIPOS_CONTACTO:
            errores["tipo"] = "Elige el tipo de mensaje."
        if len(mensaje.strip()) < 20:
            errores["mensaje"] = "Cuéntame un poco más (al menos 20 caracteres)."
        if errores:
            return cors(request, JSONResponse({"detail": "Faltan datos", "errores": errores}, status_code=422))
        # El cupo de 5 por hora cuenta mensajes enviados, no errores al escribir.
        if not permitido(contacto_ip, ip, 5, 3600):
            return cors(request, muchos)
        await run_in_threadpool(
            almacen.guardar_fila,
            "contacto_mensajes",
            {"creado": datetime.now(timezone.utc).isoformat(), "nombre": nombre, "correo": correo, "tipo": tipo, "mensaje": mensaje.strip()},
        )
        webhook = os.getenv("CONTACTO_WEBHOOK", "").strip()
        if webhook.startswith("https://discord.com/api/webhooks/"):
            tareas.add_task(avisar_discord, webhook, f"Nuevo mensaje ({tipo}) de {nombre} <{correo}>:\n{mensaje.strip()}")
        return cors(request, JSONResponse({"ok": True}, status_code=201))

    @app.post("/api/publico/medicion", status_code=204, tags=["portada"])
    async def medicion(request: Request):
        exigir_origen(request)
        if not permitido(medicion_ip, ip_cliente(request), 30, 60):
            return cors(request, Response(status_code=429))
        datos = await leer_json(request, 2048)
        # La portada envía un lote {"mediciones": [...]} (una por servicio);
        # también se acepta una sola medición, como antes.
        lote = datos.get("mediciones") if "mediciones" in datos else [datos]
        if not isinstance(lote, list) or not 1 <= len(lote) <= len(SERVICIOS):
            raise HTTPException(422, "Lote inválido")
        filas = {}
        for item in lote:
            if not isinstance(item, dict):
                raise HTTPException(422, "Lote inválido")
            servicio = _texto(item.get("servicio"), 20)
            if servicio not in SERVICIOS:
                raise HTTPException(422, "Servicio desconocido")
            ok = bool(item.get("ok"))
            try:
                ms = max(0, min(int(item.get("ms")), 120_000)) if ok else None
            except (TypeError, ValueError, OverflowError):
                raise HTTPException(422, "Tiempo inválido")
            # Un servicio repetido en el mismo lote cuenta una sola vez.
            filas[servicio] = {"servicio": servicio, "ok": int(ok), "ms": ms}
        creado = datetime.now(timezone.utc).isoformat()

        def guardar():
            for fila in filas.values():
                almacen.guardar_fila("disponibilidad", {"creado": creado, **fila})

        await run_in_threadpool(guardar)
        return cors(request, Response(status_code=204))

    @app.get("/api/publico/disponibilidad", tags=["portada"])
    def disponibilidad(request: Request):
        def calcular():
            inicio = (datetime.now(timezone.utc) - timedelta(days=31)).isoformat()
            filas = almacen.leer("SELECT creado,servicio,ok,ms FROM disponibilidad WHERE creado>=?", (inicio,))
            return resumir_disponibilidad(filas)

        respuesta = JSONResponse(en_cache("disponibilidad", calcular))
        respuesta.headers["Cache-Control"] = "public, max-age=300"
        return cors(request, respuesta)

    @app.get("/api/publico/metricas", tags=["portada"])
    def metricas(request: Request):
        def calcular():
            return resumir_publico(almacen.desde(datetime.now(timezone.utc) - timedelta(days=31)))

        respuesta = JSONResponse(en_cache("metricas", calcular))
        respuesta.headers["Cache-Control"] = "public, max-age=300"
        return cors(request, respuesta)
