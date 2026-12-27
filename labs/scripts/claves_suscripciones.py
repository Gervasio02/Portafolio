"""Crea, una sola vez, las claves de las suscripciones de las apps de Windows.

    python labs/scripts/claves_suscripciones.py --carpeta .local/suscripciones

Deja tres archivos y no muestra ninguna clave en pantalla:

- ``firma-privada.txt`` → secreto ``SUSCRIPCIONES_FIRMA`` en GitHub.
- ``clave-sereno.txt``  → secreto ``SUSCRIPCIONES_CLAVE`` en GitHub y en Sereno.
- ``firma-publica.txt`` → va dentro de cada app; no es secreta.

Guarda una copia de la carpeta fuera del computador: sin la firma privada, las apps ya
instaladas no podrían recibir permisos nuevos.
"""

import argparse
import base64
import secrets
import sys
from pathlib import Path

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec


def crear(carpeta: Path) -> None:
    carpeta.mkdir(parents=True, exist_ok=True)
    archivos = [carpeta / n for n in ("firma-privada.txt", "clave-sereno.txt", "firma-publica.txt")]
    if any(a.exists() for a in archivos):
        raise FileExistsError(f"Ya hay claves en {carpeta}. No se tocaron: reemplazarlas dejaría sin permiso a las apps instaladas.")
    clave = ec.generate_private_key(ec.SECP256R1())
    privada = clave.private_bytes(
        serialization.Encoding.DER, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    )
    publica = clave.public_key().public_bytes(
        serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    textos = (base64.b64encode(privada).decode(), secrets.token_urlsafe(36), base64.b64encode(publica).decode())
    for archivo, texto in zip(archivos, textos):
        archivo.write_text(texto, encoding="ascii")


if __name__ == "__main__":
    opciones = argparse.ArgumentParser()
    opciones.add_argument("--carpeta", type=Path, required=True)
    pedido = opciones.parse_args()
    try:
        crear(pedido.carpeta)
        print(f"Claves creadas en {pedido.carpeta}")
    except FileExistsError as error:
        print(error)
        sys.exit(1)
