"""Deterministic invoice extraction with bounded local PDF/OCR adapters."""

import io
import re
import unicodedata
from datetime import date, timedelta
from pathlib import Path

from .aparte import ejecutar

MAX_DOCUMENT_BYTES = 5 * 1024 * 1024
MAX_PDF_EXPANDIDO = 1_000_000
MAX_TEXTO = 50_000
SEGUNDOS_PDF = 15  # unos 10 de lectura más el arranque del proceso

LABELS = {
    "supplier": ("proveedor", "razon social", "emisor", "senor emisor"),
    "rut": ("rut", "rut emisor", "rut proveedor"),
    "folio": ("folio", "n factura", "factura n", "numero de factura", "factura", "numero"),
    "date": ("fecha", "fecha emision", "fecha de emision"),
    "net": ("neto", "monto neto", "valor neto", "total neto"),
    "tax": ("impuesto", "iva", "monto iva"),
    "total": ("total", "monto total", "total a pagar"),
}
FIELD_OF = {label: field for field, labels in LABELS.items() for label in labels}
NAMES = {
    "supplier": "el proveedor",
    "rut": "el RUT",
    "folio": "el folio",
    "date": "la fecha",
    "net": "el neto",
    "tax": "el IVA",
    "total": "el total",
}
AMOUNTS = ("net", "tax", "total")


def _etiqueta(texto: str) -> str:
    plano = unicodedata.normalize("NFD", texto.casefold())
    plano = "".join(c for c in plano if not unicodedata.combining(c))
    plano = re.sub(r"\(?\s*19\s*%\s*\)?|[.°º#$]", "", plano)
    return " ".join(plano.split())


def pesos(n: int) -> str:
    return "$" + f"{n:,}".replace(",", ".")


def normalize_date(value: str) -> str:
    """23-11-2026 y 23/11/2026 pasan a 2026-11-23; lo demás queda igual."""
    value = value.strip()
    match = re.fullmatch(r"(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})", value)
    return f"{match[3]}-{int(match[2]):02d}-{int(match[1]):02d}" if match else value


def valid_rut(value: str) -> bool:
    normalized = value.replace(".", "").replace("-", "").upper()
    if not re.fullmatch(r"\d{7,8}[\dK]", normalized):
        return False
    total = sum(
        int(digit) * (2 + index % 6)
        for index, digit in enumerate(reversed(normalized[:-1]))
    )
    expected = 11 - total % 11
    return normalized[-1] == (
        "K" if expected == 10 else "0" if expected == 11 else str(expected)
    )


def normalize_rut(value: str) -> str:
    clean = value.replace(".", "").replace("-", "").upper().strip()
    return clean[:-1] + "-" + clean[-1:] if clean else ""


def amount(value: str) -> int | None:
    # CLP only: reject ambiguous decimals, negatives and currency mixtures.
    value = value.strip().replace("$", "").replace("CLP", "").strip()
    if re.fullmatch(r"\d{1,3}(\.\d{3})+|\d+", value):
        number = int(value.replace(".", ""))
        return number if number <= 10**12 else None
    return None


def normalize_fields(fields: dict) -> dict:
    """Deja en formato canónico lo que escribe una persona al revisar."""
    result = dict(fields)
    for name, value in fields.items():
        if isinstance(value, str):
            value = value.strip()
            if not value:
                result[name] = None
            elif name in AMOUNTS:
                parsed = amount(value)
                result[name] = value if parsed is None else parsed
            else:
                result[name] = {"rut": normalize_rut, "date": normalize_date}.get(name, str)(value)
    return result


def extract(source: str) -> dict:
    fields = dict.fromkeys(LABELS)
    for line in source.splitlines():
        label, separator, value = line.partition(":")
        name = FIELD_OF.get(_etiqueta(label)) if separator and len(label) <= 40 else None
        # Gana la primera aparición: más abajo suelen venir los datos del
        # comprador, con otro RUT.
        if name and fields[name] is None and value.strip():
            fields[name] = amount(value) if name in AMOUNTS else value.strip()[:200]
    return normalize_fields(fields)


def texto_pdf(content: bytes) -> str:
    """Corre dentro de app.aparte: pypdf no ofrece un límite de tiempo."""
    from pypdf import apply_configuration

    grande = "El PDF es demasiado complejo para leerlo aquí. Sube solo la página de la factura"
    # Ningún flujo comprimido (página, fuente o imagen) puede inflarse sin tope.
    topes = dict.fromkeys(
        ("zlib", "lzw", "run_length", "brotli", "jbig2", "array_based_stream"), 5_000_000
    )
    try:
        with apply_configuration(**{f"{k}_maximum_output_length": v for k, v in topes.items()}):
            return _texto_pdf(content, grande)
    except ValueError:
        raise
    except MemoryError as error:
        raise ValueError(grande) from error
    except Exception as error:
        raise ValueError("PDF inválido o no procesable") from error


def _texto_pdf(content: bytes, grande: str) -> str:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(content), strict=True)
    if len(reader.pages) > 20:
        raise ValueError("El PDF admite un máximo de 20 páginas")
    if reader.is_encrypted:
        raise ValueError("No se admiten PDF cifrados")
    # Primero se mide todo y recién después se interpreta.
    expandido = 0
    for page in reader.pages:
        contenido = page.get_contents()
        expandido += len(contenido.get_data()) if contenido is not None else 0
        if expandido > MAX_PDF_EXPANDIDO:
            raise ValueError(grande)
    partes, largo = [], 0
    for page in reader.pages:
        partes.append(page.extract_text() or "")
        largo += len(partes[-1])
        if largo > MAX_TEXTO:
            break  # extract_file lo rechaza con su mensaje
    return "\n".join(partes)[: MAX_TEXTO + 1]


def extract_file(content: bytes, filename: str) -> tuple[str, str]:
    """Return extracted text and a truthful description of the local method used."""
    if not content or len(content) > MAX_DOCUMENT_BYTES:
        raise ValueError("El documento debe contener entre 1 byte y 5 MB")
    extension = Path(filename).suffix.lower()
    if extension == ".txt":
        try:
            text = content.decode("utf-8-sig")
        except UnicodeDecodeError as error:
            raise ValueError("El texto debe estar codificado en UTF-8") from error
        method = "texto UTF-8; reglas deterministas"
    elif extension == ".pdf":
        text = ejecutar(
            "pdf",
            content,
            SEGUNDOS_PDF,
            f"La lectura tardó más de {SEGUNDOS_PDF} segundos. Sube solo la página de la factura",
            "PDF inválido o no procesable",
        )
        method = "texto incrustado en PDF; reglas deterministas"
        if not text.strip():
            raise ValueError(
                "El PDF no contiene texto (parece escaneado). Sube la página como PNG o JPG"
            )
    elif extension in (".png", ".jpg", ".jpeg"):
        import pytesseract
        from PIL import Image

        try:
            with Image.open(io.BytesIO(content), formats=["PNG", "JPEG"]) as image:
                if image.width * image.height > 16_000_000:
                    raise ValueError("La imagen supera 16 megapíxeles")
                image.verify()
            # Quien llama toma antes el turno de lectura: un OCR a la vez.
            with Image.open(io.BytesIO(content), formats=["PNG", "JPEG"]) as image:
                text = pytesseract.image_to_string(
                    image.convert("L"), lang="spa", config="--psm 6", timeout=15
                )
        except ValueError:
            raise
        except pytesseract.TesseractNotFoundError as error:
            raise ValueError(
                "Este servidor no tiene instalado el lector de imágenes (Tesseract). Usa TXT o PDF con texto"
            ) from error
        except RuntimeError as error:
            raise ValueError("La lectura tardó más de 15 segundos. Prueba con una imagen más pequeña") from error
        except Exception as error:
            raise ValueError("No pude abrir la imagen: no es un PNG o JPG válido") from error
        method = "OCR local Tesseract (spa); reglas deterministas"
        if not text.strip():
            raise ValueError("No reconocí texto en la imagen. Prueba con más resolución o contraste")
    else:
        raise ValueError("Solo se admiten TXT, PDF con texto, PNG y JPG")
    if len(text) > MAX_TEXTO:
        raise ValueError("El texto extraído supera 50.000 caracteres")
    return text.strip(), method


def validate(fields: dict) -> list[str]:
    """Devuelve los motivos por los que la factura no se puede aprobar."""
    issues = []
    for field, name in NAMES.items():
        if fields.get(field) is None or fields.get(field) == "":
            issues.append(f"Falta {name} o no se pudo leer.")
    if fields.get("rut") and not valid_rut(fields["rut"]):
        issues.append(f"El RUT {fields['rut'][:20]} no es válido: su dígito verificador no calza.")
    if fields.get("date"):
        try:
            if date.fromisoformat(fields["date"]) > date.today() + timedelta(days=1):
                issues.append("La fecha de la factura está en el futuro.")
        except ValueError:
            issues.append("La fecha no existe o no tiene el formato día-mes-año.")
    for field in AMOUNTS:
        value = fields.get(field)
        if value is not None and (
            type(value) is not int or value < 0 or value > 10**12
        ):
            issues.append(f"Revisa {NAMES[field]}: debe ser un monto en pesos, sin decimales.")
    if all(type(fields.get(key)) is int for key in AMOUNTS):
        net, tax, total = (fields[key] for key in AMOUNTS)
        if net + tax != total:
            issues.append(f"Neto más IVA suma {pesos(net + tax)}, pero el total dice {pesos(total)}.")
        # El IVA se redondea al peso más cercano; se tolera 1 peso de diferencia.
        expected = (net * 19 + 50) // 100
        if abs(tax - expected) > 1:
            issues.append(f"El IVA dice {pesos(tax)} y el 19 % del neto es {pesos(expected)}.")
    return issues
