"""Límite de peticiones por IP, en memoria.

Suficiente para una sola réplica de demostración: protege el registro, el
inicio de sesión y las preguntas frente a abuso básico. Con varias réplicas
habría que moverlo a un almacenamiento compartido (por ejemplo, Redis).
"""

from __future__ import annotations

import ipaddress
import math
import os
import re
import time
from collections import deque
from threading import Lock

from starlette.requests import Request
from starlette.responses import JSONResponse

# (nombre, ruta, método, peticiones permitidas, ventana en segundos)
REGLAS: list[tuple[str, re.Pattern[str], str, int, int]] = [
    ("registro", re.compile(r"/auth/register/?$"), "POST", 5, 60),
    ("login", re.compile(r"/auth/login/?$"), "POST", 10, 60),
    ("invitado", re.compile(r"/auth/guest/?$"), "POST", 20, 60),
    ("admin", re.compile(r"/admin/session/?$"), "POST", 5, 60),
    ("observador", re.compile(r"/admin/demo/?$"), "POST", 20, 60),
    ("listar", re.compile(r"/games/?$"), "GET", 60, 60),
    ("crear", re.compile(r"/games/?$"), "POST", 20, 60),
    # Cada caso ocupa unos 7 KB en la base, para siempre si es de una cuenta.
    ("crear por día", re.compile(r"/games/?$"), "POST", 300, 86_400),
    ("jugar", re.compile(r"/games/.+"), "POST", 120, 60),
]
GLOBAL = (600, 60)
SIN_LIMITE = {"/health", "/ready"}
MAX_CLAVES = 20_000


def activo() -> bool:
    return os.getenv("RATE_LIMIT", "on").lower() not in ("off", "0", "false")


class Limitador:
    def __init__(self) -> None:
        self._eventos: dict[tuple[str, str], tuple[int, deque[float]]] = {}
        self._lock = Lock()
        self._limpieza = time.monotonic()

    def _limpiar(self, ahora: float) -> None:
        # Sin esto cada IP que pasó alguna vez quedaría en memoria para siempre.
        if ahora - self._limpieza < 60 and len(self._eventos) < MAX_CLAVES:
            return
        self._limpieza = ahora
        self._eventos = {
            clave: (ventana, cola)
            for clave, (ventana, cola) in self._eventos.items()
            if cola and ahora - cola[-1] <= ventana
        }

    def espera(self, clave: tuple[str, str], limite: int, ventana: int) -> int:
        """Anota la petición y devuelve 0, o los segundos que faltan para otra."""
        ahora = time.monotonic()
        with self._lock:
            self._limpiar(ahora)
            _, cola = self._eventos.setdefault(clave, (ventana, deque()))
            while cola and ahora - cola[0] > ventana:
                cola.popleft()
            if len(cola) >= limite:
                return max(1, math.ceil(ventana - (ahora - cola[0])))
            cola.append(ahora)
            return 0

    def lleno(self, clave: tuple[str, str], limite: int, ventana: int) -> bool:
        """Consulta sin anotar nada."""
        ahora = time.monotonic()
        with self._lock:
            _, cola = self._eventos.get(clave, (ventana, ()))
            return sum(ahora - t <= ventana for t in cola) >= limite

    def permitir(self, clave: tuple[str, str], limite: int, ventana: int) -> bool:
        return self.espera(clave, limite, ventana) == 0


def red(ip: str) -> str:
    """En IPv6 una sola conexión dispone de un /64 entero: cuenta como una IP."""
    try:
        direccion = ipaddress.ip_address(ip)
    except ValueError:
        return ip[:64]
    if direccion.version == 6 and direccion.ipv4_mapped is None:
        return str(ipaddress.ip_network((direccion, 64), strict=False))
    return ip


def ip_cliente(request: Request) -> str:
    # El proxy de Azure Container Apps agrega la IP real al final de
    # X-Forwarded-For. Lo anterior lo escribe el visitante: si se usara el
    # primer valor, bastaría inventar uno distinto para saltarse el límite.
    reenviada = request.headers.getlist("x-forwarded-for")
    if reenviada:
        ultima = ",".join(reenviada).split(",")[-1].strip()
        if ultima:
            return red(ultima)
    return request.client.host if request.client else "desconocida"


limitador = Limitador()


async def middleware_limites(request: Request, call_next):
    ruta = request.url.path
    if activo() and ruta not in SIN_LIMITE:
        ip = ip_cliente(request)
        reglas = [("*", *GLOBAL)] + [
            (nombre, limite, ventana)
            for nombre, patron, metodo, limite, ventana in REGLAS
            if request.method == metodo and patron.match(ruta)
        ]
        for nombre, limite, ventana in reglas:
            falta = limitador.espera((ip, nombre), limite, ventana)
            if falta:
                unidad = "segundo" if falta == 1 else "segundos"
                detalle = (
                    f"Vas muy rápido. Prueba de nuevo en {falta} {unidad}."
                    if falta <= 60
                    else "Abriste muchos casos hoy. Prueba de nuevo mañana."
                )
                return JSONResponse(
                    {"detail": detalle},
                    status_code=429,
                    headers={"Retry-After": str(falta)},
                )
    return await call_next(request)
