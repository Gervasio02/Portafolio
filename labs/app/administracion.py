"""Administración de los laboratorios, para Gervasio.

Usa la misma clave y el mismo bloqueo por intentos que el panel privado
(``PANEL_CLAVE``, comprobada en el servidor en cada petición). Un invitado
nunca llega aquí: su sesión temporal no sirve como clave.

Muestra cuánto ocupa cada sesión, pero no lo que contiene, y permite cerrar
una sesión que esté abusando del espacio o limpiar las vencidas.
"""

from __future__ import annotations

import logging
import os
import re
import shutil
import sqlite3

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response

# OCTET_LENGTH lee solo la cabecera de la fila; LENGTH carga el texto entero.
PESO = "OCTET_LENGTH" if sqlite3.sqlite_version_info >= (3, 43) else "LENGTH"
registro = logging.getLogger("labs.administracion")
VISITANTE = re.compile(r"invitado-[0-9a-f]{8}")


def registrar(app: FastAPI, *, db, almacen, vigente_desde, borrar_visitante, purgar, cupos) -> None:
    def responder(request: Request, datos: dict, codigo: int = 200) -> Response:
        return app.state.cors_panel(request, JSONResponse(datos, status_code=codigo))

    @app.get("/api/panel/laboratorios", tags=["panel privado"])
    def estado(request: Request):
        if rechazo := app.state.rechazo_panel(request):
            return rechazo
        desde = vigente_desde()
        with db() as c:
            uso: dict[str, dict] = {}
            for tabla in ("datasets", "documents", "incidents"):
                peso = "0" if tabla == "incidents" else f"COALESCE(SUM({PESO}(payload)),0)"
                for owner, cantidad, bytes_ in c.execute(
                    f"SELECT owner,COUNT(*),{peso} FROM {tabla} GROUP BY owner"
                ):
                    fila = uso.setdefault(owner, {"datasets": 0, "documents": 0, "incidents": 0, "bytes": 0})
                    fila[tabla] = cantidad
                    fila["bytes"] += bytes_
            invitados = {f["owner"]: f["created_at"] for f in c.execute("SELECT owner,created_at FROM guests")}
            comprobaciones = c.execute("SELECT COUNT(*),MAX(checked_at) FROM checks").fetchone()
        vacio = {"datasets": 0, "documents": 0, "incidents": 0, "bytes": 0}
        sesiones = [
            {"visitante": o, "creada": creada, "vigente": creada >= desde, **uso.get(o, vacio)}
            for o, creada in invitados.items()
        ]
        sesiones.sort(key=lambda s: (-s["bytes"], s["creada"]))
        return responder(
            request,
            {
                "sesiones": sesiones[:100],
                "vigentes": sum(s["vigente"] for s in sesiones),
                "vencidas": sum(not s["vigente"] for s in sesiones),
                "totales": {k: sum(f[k] for f in uso.values()) for k in vacio},
                "cupos": cupos,
                "comprobaciones": {"total": comprobaciones[0], "ultima": comprobaciones[1]},
                "servicios": {
                    "visitas_en_postgresql": almacen.postgres,
                    "asistente_ia": bool(os.getenv("ASISTENTE_IA_CLAVE", "").strip()),
                    "aviso_discord": bool(os.getenv("CONTACTO_WEBHOOK", "").strip()),
                    "ubicacion_aproximada": os.getenv("ANALITICA_GEO", "on").lower() != "off",
                    "lector_de_imagenes": shutil.which("tesseract") is not None,
                    "clave_larga": len(os.getenv("PANEL_CLAVE", "")) >= 16,
                },
            },
        )

    @app.post("/api/panel/laboratorios/purgar", tags=["panel privado"])
    def purgar_vencidas(request: Request):
        if rechazo := app.state.rechazo_panel(request):
            return rechazo
        with db() as c:
            borradas = purgar(c)
        registro.info("Administración: %s sesiones vencidas borradas.", borradas)
        return responder(request, {"borradas": borradas})

    @app.delete("/api/panel/laboratorios/sesiones/{visitante}", tags=["panel privado"])
    def cerrar_sesion(visitante: str, request: Request):
        if rechazo := app.state.rechazo_panel(request):
            return rechazo
        with db() as c:
            existe = VISITANTE.fullmatch(visitante) and c.execute(
                "SELECT 1 FROM guests WHERE owner=?", (visitante,)
            ).fetchone()
            if existe:
                borrar_visitante(c, visitante)
        if not existe:
            return responder(request, {"detail": "Esa sesión ya no existe"}, 404)
        registro.info("Administración: sesión %s cerrada.", visitante)
        return responder(request, {"visitante": visitante, "cerrada": True})
