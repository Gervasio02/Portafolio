"""Utilidades de red compartidas: IP del visitante, límites y lectura de JSON."""

from __future__ import annotations

import ipaddress
import json
import time
from collections import deque

from fastapi import HTTPException, Request

MAX_CLAVES = 10_000


def _direccion(texto: str):
    texto = texto.strip()
    # Algunos proxies agregan el puerto: 200.1.2.3:4567 o [2800::1]:4567.
    if texto.startswith("["):
        texto = texto[1:].split("]")[0]
    elif texto.count(":") == 1:
        texto = texto.split(":")[0]
    try:
        return ipaddress.ip_address(texto)
    except ValueError:
        return None


def ip_cliente(request: Request) -> str:
    """IP que vio el proxy de Azure, no la que declara el visitante.

    El proxy agrega la dirección real al FINAL de ``X-Forwarded-For``; lo que
    está antes lo puede escribir cualquiera. Por eso se recorre desde la
    derecha y se toma la primera dirección pública. Una red IPv6 doméstica
    entrega miles de direcciones, así que se agrupa por su prefijo /64.
    """
    partes = [p for p in ",".join(request.headers.getlist("x-forwarded-for")).split(",") if p.strip()]
    direccion = next((ip for p in reversed(partes) if (ip := _direccion(p)) and ip.is_global), None)
    if direccion is None and partes:
        direccion = _direccion(partes[-1])
    if direccion is None:
        return request.client.host if request.client else "desconocida"
    if direccion.version == 6:
        return str(ipaddress.ip_network((direccion, 64), strict=False).network_address)
    return str(direccion)


def vigentes(cola: deque, ventana: float, ahora: float | None = None) -> int:
    """Descarta lo que salió de la ventana y cuenta lo que queda."""
    ahora = time.monotonic() if ahora is None else ahora
    while cola and ahora - cola[0] > ventana:
        cola.popleft()
    return len(cola)


def podar(almacen: dict, ventana: float) -> None:
    """Evita que los contadores por IP crezcan sin límite."""
    if len(almacen) <= MAX_CLAVES:
        return
    ahora = time.monotonic()
    for clave in [k for k, cola in almacen.items() if not vigentes(cola, ventana, ahora)]:
        del almacen[clave]


async def leer_json(request: Request, limite: int, mensaje: str = "Demasiado grande") -> dict:
    crudo = await request.body()
    if len(crudo) > limite:
        raise HTTPException(413, mensaje)
    try:
        datos = json.loads(crudo or b"{}")
    except (ValueError, RecursionError):
        raise HTTPException(400, "JSON inválido")
    if not isinstance(datos, dict):
        raise HTTPException(400, "JSON inválido")
    return datos
