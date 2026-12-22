"""Turnos y presupuesto de memoria para lo pesado.

El contenedor tiene un cuarto de CPU y 512 MB. Los turnos se esperan sin
ocupar un hilo, para que /health y el resto sigan respondiendo.
"""

import asyncio
import threading
import time
from contextlib import asynccontextmanager

from fastapi import HTTPException
from fastapi.responses import Response

TROZO = 64 * 1024
MAX_EN_VUELO = 30 * 1024 * 1024


def ocupado(mensaje: str, segundos: int) -> HTTPException:
    return HTTPException(503, mensaje, headers={"Retry-After": str(segundos)})


class Turno:
    def __init__(self, espera: float, mensaje: str, reintento: int):
        self._libre = threading.Lock()
        self.espera, self.mensaje, self.reintento = espera, mensaje, reintento

    @asynccontextmanager
    async def tomar(self):
        limite = time.monotonic() + self.espera
        while not self._libre.acquire(blocking=False):
            if time.monotonic() >= limite:
                raise ocupado(self.mensaje, self.reintento)
            await asyncio.sleep(0.05)
        try:
            yield
        finally:
            self._libre.release()


class Presupuesto:
    """Bytes que el servidor retiene a la vez por subidas y descargas."""

    def __init__(self, maximo: int = MAX_EN_VUELO):
        self.maximo, self.usado, self._lock = maximo, 0, threading.Lock()

    def tomar(self, n: int) -> bool:
        with self._lock:
            if self.usado + n > self.maximo:
                return False
            self.usado += n
            return True

    def soltar(self, n: int):
        with self._lock:
            self.usado -= n


class Descarga(Response):
    """Envía por trozos y descuenta del presupuesto hasta que termina.

    Sin esto, muchas descargas lentas a la vez dejaban en memoria una copia
    completa cada una.
    """

    def __init__(self, contenido: bytes, presupuesto: Presupuesto, **opciones):
        if not presupuesto.tomar(len(contenido)):
            raise ocupado("Hay muchas descargas en curso. Intenta de nuevo en un momento.", 5)
        self._presupuesto = presupuesto
        super().__init__(contenido, **opciones)

    async def __call__(self, scope, receive, send):
        try:
            await send({"type": "http.response.start", "status": self.status_code, "headers": self.raw_headers})
            for i in range(0, len(self.body), TROZO):
                await send({"type": "http.response.body", "body": self.body[i : i + TROZO], "more_body": True})
            await send({"type": "http.response.body", "body": b""})
        finally:
            self._presupuesto.soltar(len(self.body))
