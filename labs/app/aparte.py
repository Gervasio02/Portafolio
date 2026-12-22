"""Lee PDF y Excel en un proceso aparte, que se puede matar.

Un archivo de pocos KB puede pedir minutos de CPU o cientos de MB. Un hilo no
se puede detener; un proceso sí, y si se queda sin memoria cae él y no el
servidor. Recibe el archivo por la entrada estándar y responde JSON.
"""

import json
import os
import subprocess
import sys
from pathlib import Path

MEMORIA_EXTRA = 256 * 1024 * 1024
# Lo mínimo para arrancar Python: el proceso nunca recibe las claves.
ENTORNO = ("PATH", "SYSTEMROOT", "TEMP", "TMP", "TMPDIR", "HOME", "USERPROFILE", "APPDATA", "LANG",
           "LD_LIBRARY_PATH", "VIRTUAL_ENV")


def ejecutar(tarea: str, contenido: bytes, segundos: float, lento: str, roto: str):
    """Devuelve el resultado de la tarea o ValueError con una frase para la persona."""
    entorno = {k: v for k, v in os.environ.items() if k.upper() in ENTORNO}
    try:
        proceso = subprocess.run(
            [sys.executable, "-m", "app.aparte", tarea],
            input=contenido,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            cwd=Path(__file__).parents[1],
            env={**entorno, "PYTHONIOENCODING": "utf-8", "PYTHONDONTWRITEBYTECODE": "1"},
            timeout=segundos,  # al vencer, subprocess mata el proceso
        )
    except subprocess.TimeoutExpired as error:
        raise ValueError(lento) from error
    if proceso.returncode:
        raise ValueError(roto)
    respuesta = json.loads(proceso.stdout)
    if "error" in respuesta:
        raise ValueError(respuesta["error"])
    return respuesta["resultado"]


def _acotar_memoria():
    """Solo en Linux, que es donde corre publicado."""
    try:
        import resource

        # Si falta memoria en el contenedor, que el sistema elija este proceso.
        Path("/proc/self/oom_score_adj").write_text("1000")
        usada = int(Path("/proc/self/statm").read_text().split()[0]) * resource.getpagesize()
        resource.setrlimit(resource.RLIMIT_AS, (usada + MEMORIA_EXTRA,) * 2)
    except (ImportError, OSError, ValueError):
        pass


def _principal(tarea: str) -> dict:
    if tarea == "pdf":
        import pypdf  # noqa: F401 - se carga antes de fijar el tope de memoria

        from .documents import texto_pdf as leer
    else:
        import openpyxl  # noqa: F401

        from .data import tabla_xlsx as leer
    contenido = sys.stdin.buffer.read()
    _acotar_memoria()
    try:
        return {"resultado": leer(contenido)}
    except ValueError as error:
        return {"error": str(error)}


if __name__ == "__main__":
    print(json.dumps(_principal(sys.argv[1])))
