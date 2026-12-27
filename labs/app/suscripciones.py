"""Suscripciones de las apps de Windows. El contrato completo está en SUSCRIPCIONES.md.

- ``POST /api/suscripciones/revisar`` lo llama la app: parte la prueba de 7 días la
  primera vez y siempre devuelve un permiso firmado.
- ``/api/suscripciones/admin`` lo llama Sereno con ``SUSCRIPCIONES_CLAVE``.

A diferencia de la analítica, aquí SQLite no sirve de respaldo en producción: se
borraría al dormirse la app y cada cliente volvería a empezar su prueba. Sin
PostgreSQL se responde 503, y las apps siguen con el permiso que ya tienen.
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import logging
import os
import re
import secrets
import threading
import time
from collections import defaultdict, deque
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone

from cryptography.exceptions import UnsupportedAlgorithm
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse

from .analitica import ZONA, Almacen, _texto
from .red import leer_json, podar, vigentes

registro = logging.getLogger("labs.suscripciones")

APPS = {"caja": "CAJA", "cuadra": "CUADRA"}  # nombre de la app → prefijo de sus códigos
DIAS_PRUEBA = 7
DIAS_SIN_CONEXION = 30
MAX_NUEVOS_IP = 10  # equipos nuevos por conexión y día
MAX_NUEVOS_DIA = 300  # y por app en total, para que nadie llene la base
MAX_FICHAS = 2000
REINTENTO_BASE = 60  # segundos entre intentos si PostgreSQL no respondía al arrancar
HILOS = 4  # propios: si la base se traba, el resto de Laboratorios sigue atendiendo
MAX_CUERPO = 4 * 1024
LETRAS = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"  # sin 0/O ni 1/I/L
PLANES = {"semana": (7, "dias"), "mes": (1, "meses"), "ano": (12, "meses"), "indefinida": None}
TOPES = {"dias": 3650, "meses": 120}
EQUIPO = re.compile(r"[0-9a-f]{64}")
VERSION = re.compile(r"[0-9A-Za-z.+-]{1,32}")
TERMINOS = re.compile(r"\d{4}-\d{2}")
CAMPOS = (
    "id", "app", "codigo", "tipo", "suspendida", "plan", "cliente", "contacto", "nota",
    "inicio", "vence", "visto", "version", "terminos", "creado", "revision", "codigo_manual",
)  # fmt: skip


def iso(momento: datetime) -> str:
    return momento.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def fecha(texto: str) -> datetime:
    return datetime.strptime(texto, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


def sumar(desde: datetime, cantidad: int, unidad: str) -> datetime:
    """Suma en hora de Chile, para que venza a la misma hora aunque cambie el horario.

    Un mes desde el 31 de enero termina el último día de febrero.
    """
    local = desde.astimezone(ZONA)
    if unidad == "dias":
        return (local + timedelta(days=cantidad)).astimezone(timezone.utc)
    meses = local.month - 1 + cantidad
    ano, mes = local.year + meses // 12, meses % 12 + 1
    siguiente = datetime(ano + mes // 12, mes % 12 + 1, 1)
    ultimo = (siguiente - timedelta(days=1)).day
    return local.replace(year=ano, month=mes, day=min(local.day, ultimo)).astimezone(timezone.utc)


def _b64(datos: bytes) -> str:
    return base64.urlsafe_b64encode(datos).rstrip(b"=").decode()


class Firma:
    def __init__(self, crudo: str):
        der = base64.b64decode(crudo, validate=True)
        clave = serialization.load_der_private_key(der, password=None)
        if not isinstance(clave, ec.EllipticCurvePrivateKey) or not isinstance(clave.curve, ec.SECP256R1):
            raise ValueError("no es P-256")
        publica = clave.public_key().public_bytes(
            serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
        )
        self._clave = clave
        # Sale de la propia clave: al cambiarla no hay un nombre aparte que pueda quedar viejo.
        self.nombre = hashlib.sha256(publica).hexdigest()[:8]
        self._sal = hashlib.sha256(b"origen|" + der).digest()

    def origen(self, ip: str) -> str:
        """Reconoce altas desde una misma conexión sin guardar la IP."""
        return hmac.new(self._sal, ip.encode(), hashlib.sha256).hexdigest()[:24]

    def permiso(self, datos: dict) -> str:
        parte = _b64(json.dumps({**datos, "clave": self.nombre}, ensure_ascii=False, separators=(",", ":")).encode())
        r, s = decode_dss_signature(self._clave.sign(parte.encode("ascii"), ec.ECDSA(hashes.SHA256())))
        return f"{parte}.{_b64(r.to_bytes(32, 'big') + s.to_bytes(32, 'big'))}"


def cargar_firma() -> Firma | None:
    crudo = os.getenv("SUSCRIPCIONES_FIRMA", "").strip()
    if not crudo:
        return None
    try:
        return Firma(crudo)
    except (ValueError, TypeError, UnsupportedAlgorithm):
        # Sin el detalle del error: podría mostrar parte de la clave.
        registro.error("SUSCRIPCIONES_FIRMA no es una clave P-256 válida: las suscripciones quedan cerradas.")
        return None


class Suscripciones:
    """Equipos y movimientos, en la misma base que la analítica."""

    def __init__(self, almacen: Almacen):
        self.almacen = almacen
        clave = "BIGSERIAL PRIMARY KEY" if almacen.postgres else "INTEGER PRIMARY KEY"
        with self._conexion() as c:
            c.execute(
                f"""CREATE TABLE IF NOT EXISTS suscripciones(
                    id {clave}, app TEXT NOT NULL, equipo TEXT NOT NULL, codigo TEXT NOT NULL UNIQUE,
                    tipo TEXT NOT NULL, suspendida INTEGER NOT NULL DEFAULT 0, plan TEXT NOT NULL,
                    cliente TEXT NOT NULL DEFAULT '', contacto TEXT NOT NULL DEFAULT '', nota TEXT NOT NULL DEFAULT '',
                    inicio TEXT NOT NULL, vence TEXT, visto TEXT NOT NULL, version TEXT NOT NULL,
                    terminos TEXT NOT NULL, creado TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, codigo_manual TEXT,
                    origen TEXT NOT NULL DEFAULT '', UNIQUE(app, equipo))"""
            )
            c.execute("CREATE INDEX IF NOT EXISTS suscripciones_origen ON suscripciones(origen, creado)")
            c.execute(
                f"""CREATE TABLE IF NOT EXISTS suscripciones_movimientos(
                    id {clave}, equipo_id BIGINT NOT NULL, codigo TEXT NOT NULL,
                    accion TEXT NOT NULL, detalle TEXT NOT NULL, creado TEXT NOT NULL)"""
            )

    @contextmanager
    def _conexion(self):
        """Con plazo: una base trabada responde 503 en segundos en vez de dejar a todos esperando."""
        with self.almacen._conexion() as c:
            if self.almacen.postgres:
                c.execute("SET LOCAL lock_timeout = '3s'")
                c.execute("SET LOCAL statement_timeout = '5s'")
            yield c

    def _leer(self, consulta: str, valores: tuple = ()) -> list[dict]:
        with self._conexion() as c:
            cursor = c.execute(self.almacen._sql(consulta), valores)
            nombres = [d[0] for d in cursor.description]
            return [dict(zip(nombres, fila)) for fila in cursor.fetchall()]

    def equipo(self, ident: int) -> str:
        return self._leer("SELECT equipo FROM suscripciones WHERE id=?", (ident,))[0]["equipo"]

    def _una(self, c, donde: str, valores: tuple) -> dict | None:
        fila = c.execute(self.almacen._sql(f"SELECT {','.join(CAMPOS)} FROM suscripciones WHERE {donde}"), valores).fetchone()
        return dict(zip(CAMPOS, fila)) if fila else None

    def _anotar(self, c, ficha: dict, accion: str, detalle: str, ahora: datetime):
        c.execute(
            self.almacen._sql("INSERT INTO suscripciones_movimientos(equipo_id,codigo,accion,detalle,creado) VALUES(?,?,?,?,?)"),
            (ficha["id"], ficha["codigo"], accion, detalle, iso(ahora)),
        )

    def ver(self, app: str, equipo: str, version: str, terminos: str, ahora: datetime) -> dict | None:
        """Busca un equipo conocido y anota que se conectó. Uno registrado a mano completa aquí sus términos."""
        with self._conexion() as c:
            c.execute(
                self.almacen._sql(
                    "UPDATE suscripciones SET visto=?, version=?, terminos=CASE WHEN terminos='' THEN ? ELSE terminos END "
                    "WHERE app=? AND equipo=?"
                ),
                (iso(ahora), version, terminos, app, equipo),
            )
            return self._una(c, "app=? AND equipo=?", (app, equipo))

    def crear(self, app: str, equipo: str, version: str, terminos: str, ahora: datetime, origen: str = "") -> dict:
        """Con ``origen`` se aplican los topes diarios; Sereno registra a mano, sin ellos."""
        with self._conexion() as c:
            # Una alta a la vez: si no, varias simultáneas cuentan antes de que se guarde ninguna.
            c.execute("SELECT pg_advisory_xact_lock(727401)" if self.almacen.postgres else "BEGIN IMMEDIATE")
            if origen:
                # Van en la base: en memoria se borrarían cada vez que la app se duerme.
                desde = iso(ahora - timedelta(days=1))
                contar = "SELECT COUNT(*) FROM suscripciones WHERE {} AND creado>=?"
                if c.execute(self.almacen._sql(contar.format("origen=?")), (origen, desde)).fetchone()[0] >= MAX_NUEVOS_IP:
                    raise HTTPException(429, "Desde esta conexión ya se iniciaron varias pruebas. Inténtalo mañana.")
                # Por app: que se llene una no impide empezar la prueba de otra.
                del_dia = contar.format("origen<>'' AND app=?")
                if c.execute(self.almacen._sql(del_dia), (app, desde)).fetchone()[0] >= MAX_NUEVOS_DIA:
                    registro.warning("Suscripciones: %s llegó al tope de %s pruebas nuevas por día.", app, MAX_NUEVOS_DIA)
                    raise HTTPException(429, "Hoy se iniciaron demasiadas pruebas. Inténtalo mañana.")
            momento, vence = iso(ahora), iso(ahora + timedelta(days=DIAS_PRUEBA))
            for _ in range(5):
                azar = "".join(secrets.choice(LETRAS) for _ in range(8))
                nuevas = c.execute(
                    self.almacen._sql(
                        "INSERT INTO suscripciones(app,equipo,codigo,tipo,plan,inicio,vence,visto,version,terminos,creado,origen) "
                        "VALUES(?,?,?,'prueba','prueba',?,?,?,?,?,?,?) ON CONFLICT DO NOTHING"
                    ),
                    (app, equipo, f"{APPS[app]}-{azar[:4]}-{azar[4:]}", momento, vence, momento, version, terminos, momento, origen),
                ).rowcount
                # Si no entró, el equipo ya existía (dos llamadas a la vez) o el código se repitió.
                if ficha := self._una(c, "app=? AND equipo=?", (app, equipo)):
                    if nuevas:
                        accion = "prueba" if origen else "registrar"
                        self._anotar(c, ficha, accion, f"Prueba de {DIAS_PRUEBA} días", ahora)
                    return ficha
        raise HTTPException(503, "No se pudo registrar el equipo. Inténtalo de nuevo.")

    def listar(self, buscar: str = "") -> tuple[list[dict], list[dict]]:
        """Primero los clientes: una avalancha de pruebas no puede esconderlos ni tapar sus movimientos."""
        donde, valores = "", ()
        if buscar:
            limpio = re.sub(r"([\\%_])", r"\\\1", buscar.lower())
            donde = "WHERE " + " OR ".join(f"LOWER({k}) LIKE ? ESCAPE '\\'" for k in ("codigo", "cliente", "contacto"))
            valores = (f"%{limpio}%",) * 3
        return (
            self._leer(
                f"""SELECT {','.join(CAMPOS)}, CASE WHEN origen='' THEN 1 ELSE
                    (SELECT COUNT(*) FROM suscripciones o WHERE o.origen=s.origen AND o.app=s.app) END AS misma_red
                    FROM suscripciones s {donde}
                    ORDER BY CASE WHEN tipo='suscripcion' THEN 0 ELSE 1 END, visto DESC LIMIT {MAX_FICHAS}""",
                valores,
            ),
            self._leer(
                "SELECT equipo_id,codigo,accion,detalle,creado FROM suscripciones_movimientos "
                "WHERE accion<>'prueba' ORDER BY id DESC LIMIT 200"
            ),
        )

    def cambiar(self, ident: int, decidir, ahora: datetime) -> dict:
        """Aplica ``decidir(ficha) -> (cambios, acción, detalle)`` sin pisar otro cambio simultáneo."""
        with self._conexion() as c:
            if self.almacen.postgres:
                c.execute("SELECT id FROM suscripciones WHERE id=%s FOR UPDATE", (ident,))
            else:
                c.execute("BEGIN IMMEDIATE")
            ficha = self._una(c, "id=?", (ident,))
            if not ficha:
                raise HTTPException(404, "Ese equipo no existe.")
            cambios, accion, detalle = decidir(ficha)
            if cambios:
                cambios = {**cambios, "revision": ficha["revision"] + 1}
                c.execute(
                    self.almacen._sql(f"UPDATE suscripciones SET {','.join(f'{k}=?' for k in cambios)} WHERE id=?"),
                    (*cambios.values(), ident),
                )
            self._anotar(c, ficha, accion, detalle, ahora)
            return {**ficha, **cambios}


def estado(ficha: dict, ahora: datetime) -> str:
    if ficha["suspendida"]:
        return "suspendida"
    return "vencida" if ficha["vence"] and fecha(ficha["vence"]) <= ahora else "activa"


def a_la_vista(ficha: dict, ahora: datetime) -> dict:
    return {**{k: v for k, v in ficha.items() if k != "suspendida"}, "estado": estado(ficha, ahora)}


def datos_permiso(ficha: dict, equipo: str, ahora: datetime, manual: bool = False) -> dict:
    vence = ficha["vence"]
    if ficha["tipo"] == "prueba" or manual:
        revisar = vence
    else:
        limite = iso(ahora + timedelta(days=DIAS_SIN_CONEXION))
        revisar = min(limite, vence) if vence else limite
    return {
        "v": 1, "app": ficha["app"], "equipo": equipo, "codigo": ficha["codigo"], "tipo": ficha["tipo"],
        "estado": "suspendida" if ficha["suspendida"] else "activa", "plan": ficha["plan"], "cliente": ficha["cliente"],
        "inicio": ficha["inicio"], "vence": vence, "emitido": iso(ahora), "revisar": revisar,
    }  # fmt: skip


def calcular_plan(ficha: dict, datos: dict, ahora: datetime) -> tuple[dict, str]:
    """Nuevo vencimiento. Suma a una suscripción vigente, salvo que se pida reemplazarla."""
    plan = datos.get("plan")
    if plan == "personalizada":
        cantidad, unidad = datos.get("cantidad"), datos.get("unidad")
        if not isinstance(unidad, str) or unidad not in TOPES or type(cantidad) is not int or not 1 <= cantidad <= TOPES[unidad]:
            raise HTTPException(422, "Escribe la duración: de 1 a 3650 días o de 1 a 120 meses.")
    elif isinstance(plan, str) and plan in PLANES:
        cantidad, unidad = PLANES[plan] or (None, None)
    else:
        raise HTTPException(422, "Elige una duración válida.")
    suma = (
        ficha["tipo"] == "suscripcion" and ficha["vence"] and fecha(ficha["vence"]) > ahora and datos.get("reemplazar") is not True
    )
    cambios = {"tipo": "suscripcion", "plan": plan, "suspendida": 0}
    if cantidad is None:
        return {**cambios, "inicio": ficha["inicio"] if suma else iso(ahora), "vence": None}, "Sin vencimiento"
    vence = sumar(fecha(ficha["vence"]) if suma else ahora, cantidad, unidad)
    if vence.year > ahora.year + 50:
        raise HTTPException(422, "Es demasiado tiempo: usa la suscripción indefinida.")
    nombre = {"dias": ("día", "días"), "meses": ("mes", "meses")}[unidad][cantidad != 1]
    return (
        {**cambios, "inicio": ficha["inicio"] if suma else iso(ahora), "vence": iso(vence)},
        f"{cantidad} {nombre}{' más' if suma else ''}, hasta {iso(vence)}",
    )


def registrar(app: FastAPI, almacen: Almacen, ip_cliente) -> None:
    firma = cargar_firma()
    produccion = os.getenv("APP_ENV", "").lower() == "production"
    guardado: dict = {"base": None, "intento": None}
    candado = threading.Lock()
    intentos: dict[str, deque] = defaultdict(deque)
    hilos = ThreadPoolExecutor(HILOS, thread_name_prefix="suscripciones")

    async def en_hilo(funcion, *partes):
        return await asyncio.get_running_loop().run_in_executor(hilos, funcion, *partes)

    def preparar() -> Suscripciones | None:
        """Abre la base. Si PostgreSQL no respondía al arrancar, vuelve a probar cada minuto."""
        # Quien llega mientras otro prueba no espera: ocuparía los hilos de todo Laboratorios.
        if not candado.acquire(blocking=False):
            return guardado["base"]
        try:
            ahora = time.monotonic()
            if guardado["base"] or (guardado["intento"] is not None and ahora - guardado["intento"] < REINTENTO_BASE):
                return guardado["base"]
            primero, guardado["intento"] = guardado["intento"] is None, ahora
            propio = almacen if primero or almacen.postgres or not produccion else Almacen(almacen.sqlite_path)
            if produccion and not propio.postgres:
                registro.warning("Suscripciones cerradas: necesitan PostgreSQL.")
            else:
                guardado["base"] = Suscripciones(propio)
        except Exception as error:  # noqa: BLE001 - no debe botar los laboratorios
            registro.error("Suscripciones cerradas: no se pudo preparar la base (%s).", type(error).__name__)
        finally:
            candado.release()
        return guardado["base"]

    if firma:
        preparar()

    async def lista() -> Suscripciones:
        base = guardado["base"] or (await en_hilo(preparar) if firma else None)
        if not base:
            raise HTTPException(503, "Las suscripciones no están disponibles en este momento.")
        return base

    def responder(datos: dict) -> JSONResponse:
        return JSONResponse(datos, headers={"Cache-Control": "no-store"})

    async def con_base(funcion, *partes):
        """La base puede cortarse a mitad de camino: se responde 503, nunca un detalle interno."""
        try:
            return await en_hilo(funcion, *partes)
        except HTTPException:
            raise
        except Exception as error:  # noqa: BLE001
            registro.error("Suscripciones: falló la base (%s).", type(error).__name__)
            raise HTTPException(503, "Las suscripciones no están disponibles en este momento.") from None

    def identificar(datos: dict) -> tuple[str, str]:
        nombre, equipo = (datos.get(k) if isinstance(datos.get(k), str) else "" for k in ("app", "equipo"))
        if nombre not in APPS or not EQUIPO.fullmatch(equipo):
            raise HTTPException(422, "Los datos del equipo no son válidos.")
        return nombre, equipo

    @app.post("/api/suscripciones/revisar", tags=["suscripciones"])
    async def revisar(request: Request):
        actual = await lista()
        datos = await leer_json(request, MAX_CUERPO)
        nombre, equipo = identificar(datos)
        version = datos.get("version")
        if not isinstance(version, str) or not VERSION.fullmatch(version):
            raise HTTPException(422, "Los datos del equipo no son válidos.")
        ahora = datetime.now(timezone.utc).replace(microsecond=0)
        terminos = datos.get("terminos")
        terminos = terminos if isinstance(terminos, str) and TERMINOS.fullmatch(terminos) else ""
        ficha = await con_base(actual.ver, nombre, equipo, version, terminos, ahora)
        if ficha is None:
            if not terminos:
                raise HTTPException(409, "Falta aceptar los términos y condiciones.")
            ficha = await con_base(actual.crear, nombre, equipo, version, terminos, ahora, firma.origen(ip_cliente(request)))
        return responder({"permiso": firma.permiso(datos_permiso(ficha, equipo, ahora)), "codigo": ficha["codigo"]})

    async def exigir_clave(request: Request) -> Suscripciones:
        clave = os.getenv("SUSCRIPCIONES_CLAVE", "").strip()
        if len(clave) < 32:
            raise HTTPException(503, "La administración de suscripciones no está configurada.")
        # La clave correcta pasa siempre: si no, un vecino de red podría dejar fuera a Gervasio.
        if not secrets.compare_digest(request.headers.get("authorization", "").encode(), f"Bearer {clave}".encode()):
            podar(intentos, 900)
            cola = intentos[ip_cliente(request)]
            if vigentes(cola, 900) >= 5:
                raise HTTPException(429, "Demasiados intentos. Espera 15 minutos.")
            cola.append(time.monotonic())
            raise HTTPException(401, "Clave incorrecta")
        return await lista()

    @app.get("/api/suscripciones/admin", tags=["suscripciones"])
    async def admin(request: Request, buscar: str = ""):
        fichas, movimientos = await con_base((await exigir_clave(request)).listar, _texto(buscar, 80))
        ahora = datetime.now(timezone.utc)
        return responder({"ahora": iso(ahora), "equipos": [a_la_vista(f, ahora) for f in fichas], "movimientos": movimientos})

    @app.post("/api/suscripciones/admin/registrar", tags=["suscripciones"])
    async def registrar_a_mano(request: Request):
        """Para un equipo sin internet, o si alguien agotó los topes de altas del día."""
        actual = await exigir_clave(request)
        nombre, equipo = identificar(await leer_json(request, MAX_CUERPO))
        ahora = datetime.now(timezone.utc).replace(microsecond=0)
        ficha = await con_base(actual.crear, nombre, equipo, "sin conexión", "", ahora)
        return responder({"equipo": a_la_vista(ficha, ahora)})

    @app.post("/api/suscripciones/admin/{ident}/{accion}", tags=["suscripciones"])
    async def ordenar(ident: int, accion: str, request: Request):
        actual = await exigir_clave(request)
        datos = await leer_json(request, MAX_CUERPO)
        ahora = datetime.now(timezone.utc).replace(microsecond=0)
        if not 1 <= ident <= 2**53:
            raise HTTPException(404, "Ese equipo no existe.")
        # Solo lo que vino: activar sin escribir el nombre no borra el que ya estaba.
        ficha_nueva = {
            k: _texto(datos[k], tope) for k, tope in (("cliente", 80), ("contacto", 120), ("nota", 300)) if k in datos
        }

        def decidir(ficha: dict) -> tuple[dict, str, str]:
            # Una orden repetida, o dada mirando datos viejos, no debe sumar dos veces.
            if type(datos.get("revision")) is not int or datos["revision"] != ficha["revision"]:
                raise HTTPException(409, "Esta suscripción cambió mientras la mirabas. Revísala y confirma de nuevo.")
            if accion == "activar":
                cambios, detalle = calcular_plan(ficha, datos, ahora)
                return {**ficha_nueva, **cambios}, accion, detalle
            if accion == "suspender":
                return {"suspendida": 1}, accion, "Se bloquea en la próxima conexión"
            if accion == "reanudar":
                return {"suspendida": 0}, accion, "Vuelve a funcionar hasta su vencimiento"
            if accion == "datos":
                return ficha_nueva, accion, "Se actualizaron los datos del cliente"
            if ficha["tipo"] != "suscripcion" or estado(ficha, ahora) != "activa":
                raise HTTPException(409, "Primero activa la suscripción de este equipo.")
            return {"codigo_manual": iso(ahora)}, accion, "Código manual: sirve sin conectarse"

        if accion not in ("activar", "suspender", "reanudar", "datos", "codigo"):
            raise HTTPException(404, "Esa acción no existe.")
        ficha = await con_base(actual.cambiar, ident, decidir, ahora)
        if accion == "codigo":
            equipo = await con_base(actual.equipo, ident)
            return responder({"permiso": firma.permiso(datos_permiso(ficha, equipo, ahora, manual=True)), "vence": ficha["vence"], "equipo": a_la_vista(ficha, ahora)})
        return responder({"equipo": a_la_vista(ficha, ahora)})
