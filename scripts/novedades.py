"""Genera portal/novedades/novedades.json y feed.xml desde los PR fusionados.

Cada commit de main cuyo título termina en «(#N)» es un pull request
fusionado. El área se deduce de las carpetas que tocó. Se ejecuta en el flujo
«Publicar portada» antes de subir a GitHub Pages (necesita historial completo:
checkout con fetch-depth: 0). Uso local: python scripts/novedades.py
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from datetime import datetime, timezone
from email.utils import format_datetime
from pathlib import Path
from xml.sax.saxutils import escape

RAIZ = Path(__file__).resolve().parent.parent
DESTINO = RAIZ / "portal" / "novedades"
REPO = "https://github.com/Gervasio02/Portafolio"
SITIO = "https://gervasio.sbs"
PR = re.compile(r"^(?P<titulo>.+?)\s*\(#(?P<numero>\d+)\)$")
AREAS = [
    ("portal/", "Portada"),
    ("asistente/", "Asistente"),
    ("labs/", "Laboratorios"),
    ("flota/", "Control de Flota"),
    ("bodeganet/", "BodegaNet"),
    ("taskflow/", "TaskFlow"),
    ("reservaya/", "ReservaYa"),
    ("tiendanova/", "TiendaNova"),
    ("snake/", "Snake"),
    ("interrogatorio/", "Interrogatorio"),
    ("caja/", "Caja"),
    (".github/", "Integración continua"),
]


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=RAIZ, check=True, capture_output=True, text=True).stdout


def areas_de(commit: str) -> list[str]:
    archivos = git("show", "--name-only", "--format=", commit).splitlines()
    vistas = []
    for prefijo, nombre in AREAS:
        if any(a.startswith(prefijo) for a in archivos) and nombre not in vistas:
            vistas.append(nombre)
    return vistas or ["General"]


def leer(rama: str, limite: int) -> list[dict]:
    salida = git("log", rama, "--first-parent", f"-{limite * 3}", "--format=%H%x1f%aI%x1f%s")
    notas = []
    for linea in salida.splitlines():
        sha, fecha, asunto = linea.split("\x1f")
        m = PR.match(asunto)
        if not m:
            continue
        notas.append(
            {
                "numero": int(m["numero"]),
                "titulo": m["titulo"],
                "fecha": fecha,
                "areas": areas_de(sha),
                "enlace": f"{REPO}/pull/{m['numero']}",
            }
        )
        if len(notas) >= limite:
            break
    return notas


def rss(notas: list[dict]) -> str:
    items = "".join(
        f"""
    <item>
      <title>{escape(n["titulo"])}</title>
      <link>{escape(n["enlace"])}</link>
      <guid isPermaLink="true">{escape(n["enlace"])}</guid>
      <pubDate>{format_datetime(datetime.fromisoformat(n["fecha"]).astimezone(timezone.utc))}</pubDate>
      <category>{escape(", ".join(n["areas"]))}</category>
    </item>"""
        for n in notas
    )
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Novedades · Portafolio de Gervasio Torres</title>
    <link>{SITIO}/novedades/</link>
    <atom:link href="{SITIO}/novedades/feed.xml" rel="self" type="application/rss+xml"/>
    <description>Cada cambio que llega a producción en gervasio.sbs y sus apps.</description>
    <language>es-cl</language>{items}
  </channel>
</rss>
"""


def main() -> int:
    rama = sys.argv[1] if len(sys.argv) > 1 else "HEAD"
    notas = leer(rama, 60)
    DESTINO.mkdir(parents=True, exist_ok=True)
    (DESTINO / "novedades.json").write_text(
        json.dumps({"generado": datetime.now(timezone.utc).isoformat(timespec="seconds"), "notas": notas}, ensure_ascii=False, indent=1) + "\n",
        encoding="utf-8",
    )
    (DESTINO / "feed.xml").write_text(rss(notas), encoding="utf-8")
    print(f"{len(notas)} novedades escritas en {DESTINO.relative_to(RAIZ)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
