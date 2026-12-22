"""Bounded, reproducible tabular ingestion without evaluating user content."""

import csv
import io
import math
import re
import zipfile
from collections import Counter
from pathlib import Path
from statistics import median

from .aparte import ejecutar

MAX_BYTES = 5 * 1024 * 1024
MAX_ROWS = 10000
MAX_COLUMNS = 64
MAX_CARACTERES = MAX_BYTES  # un CSV permitido siempre cabe
SEGUNDOS_XLSX = 60
BINARIOS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")

SIMPLE = re.compile(r"[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d{1,3})?", re.ASCII)
MILES_CL = re.compile(r"[+-]?[1-9]\d{0,2}(\.\d{3})+", re.ASCII)
CHILENO = re.compile(r"[+-]?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?", re.ASCII)
INGLES = re.compile(r"[+-]?\d{1,3}(,\d{3})+(\.\d+)?", re.ASCII)


def _decodificar(content: bytes) -> str:
    """UTF-8 y, si no calza, Windows-1252: así guarda los CSV Excel en Chile."""
    try:
        return content.decode("utf-8-sig")
    except UnicodeDecodeError:
        pass
    try:
        return content.decode("cp1252")
    except UnicodeDecodeError as error:
        raise ValueError(
            "No pude leer los caracteres del CSV. Guárdalo como «CSV UTF-8» y vuelve a subirlo"
        ) from error


def _separador(source: str) -> str:
    """El separador que más se repite en el encabezado, fuera de comillas."""
    linea = next((x for x in source.splitlines() if x.strip()), "")
    visible = re.sub(r'"[^"]*"', "", linea)
    return max(",;\t|", key=visible.count) if any(c in visible for c in ",;\t|") else ","


def _celda(value) -> str:
    if value is None:
        return ""
    if hasattr(value, "isoformat"):
        # Una fecha de Excel sin hora no debe terminar en «00:00:00».
        return value.isoformat().replace("T", " ").removesuffix(" 00:00:00")
    return str(value)


def _agregar(table: list, row: list[str], suma: int) -> int:
    """Suma una fila y corta apenas el texto total supera el tope."""
    suma += sum(map(len, row))
    if suma > MAX_CARACTERES:
        # Un Excel de 18 KB puede repetir un texto largo miles de veces.
        raise ValueError("La planilla tiene demasiado texto: admite hasta 5 millones de caracteres")
    if any(len(cell) > 4000 for cell in row):
        raise ValueError("Cada celda admite hasta 4.000 caracteres")
    table.append(row)
    return suma


def tabla_xlsx(content: bytes) -> list[list[str]]:
    """Corre dentro de app.aparte, con tiempo y memoria acotados."""
    from openpyxl import load_workbook

    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            entries = archive.infolist()
            if (
                len(entries) > 1000
                or sum(entry.file_size for entry in entries) > 30 * 1024 * 1024
            ):
                raise ValueError("El Excel expandido supera el límite permitido")
            if any(
                "vbaproject" in entry.filename.lower()
                or "externallinks" in entry.filename.lower()
                for entry in entries
            ):
                raise ValueError("No se permiten macros ni enlaces externos")
        workbook = load_workbook(
            io.BytesIO(content), read_only=True, data_only=False, keep_links=False
        )
        try:
            sheet = workbook.active
            if not hasattr(sheet, "iter_rows"):
                raise ValueError("La primera hoja del Excel no es una tabla")
            # Las dimensiones que declara el archivo pueden faltar o mentir:
            # el límite real se aplica fila por fila más abajo.
            if (sheet.max_row or 0) > MAX_ROWS + 1 or (sheet.max_column or 0) > MAX_COLUMNS:
                raise ValueError("Máximo 10.000 registros y 64 columnas")
            table, suma = [], 0
            for row in sheet.iter_rows():
                if len(table) > MAX_ROWS or len(row) > MAX_COLUMNS:
                    raise ValueError("Máximo 10.000 registros y 64 columnas")
                if any(cell.data_type == "f" for cell in row):
                    raise ValueError(
                        "No se permiten fórmulas en Excel; exporta sus valores"
                    )
                suma = _agregar(table, [_celda(cell.value) for cell in row], suma)
        finally:
            workbook.close()
    except ValueError:
        raise
    except Exception as error:  # noqa: BLE001 - openpyxl falla de muchas formas con archivos rotos
        raise ValueError("No pude abrir el Excel: el archivo está dañado o no es un .xlsx") from error
    return table


def ingest(content: bytes, filename: str) -> tuple[list[str], list[list[str]]]:
    if not content or len(content) > MAX_BYTES:
        raise ValueError("El archivo debe contener entre 1 byte y 5 MB")
    extension = Path(filename).suffix.lower()
    if extension == ".csv":
        source = _decodificar(content)
        if BINARIOS.search(source):
            raise ValueError("El CSV contiene caracteres binarios")
        try:
            # Las líneas totalmente en blanco (típicas al final) no son filas.
            table, suma = [], 0
            for row in csv.reader(io.StringIO(source, newline=""), delimiter=_separador(source), strict=True):
                if row:
                    if len(row) > MAX_COLUMNS:
                        raise ValueError("Máximo 10.000 registros y 64 columnas")
                    suma = _agregar(table, row, suma)
                if len(table) > MAX_ROWS + 1:
                    raise ValueError("Máximo 10.000 registros y 64 columnas")
        except csv.Error as error:
            raise ValueError("CSV mal formado: revisa que las comillas estén cerradas") from error
    elif extension == ".xlsx":
        table = ejecutar(
            "xlsx",
            content,
            SEGUNDOS_XLSX,
            f"Leer el Excel tomó más de {SEGUNDOS_XLSX} segundos. Guárdalo como CSV y vuelve a subirlo",
            "No pude abrir el Excel: el archivo está dañado o es demasiado pesado",
        )
    else:
        raise ValueError("Solo se admiten archivos CSV y XLSX sin fórmulas")
    if not table or not table[0]:
        raise ValueError("Falta la fila de encabezados")
    headers = [str(value).strip() for value in table[0]]
    if not all(headers) or len(set(headers)) != len(headers):
        raise ValueError("Los encabezados deben ser únicos y no estar vacíos")
    if len(headers) > MAX_COLUMNS or len(table) > MAX_ROWS + 1:
        raise ValueError("Máximo 10.000 registros y 64 columnas")
    distinta = next((i for i, row in enumerate(table[1:], 2) if len(row) != len(headers)), None)
    if distinta:
        raise ValueError(
            f"La fila {distinta} tiene {len(table[distinta - 1])} columnas y el encabezado {len(headers)}: "
            "todas deben tener el mismo número de columnas"
        )
    return headers, [[str(cell) for cell in row] for row in table[1:]]


def clean(rows: list[list[str]], drop_incomplete: bool) -> tuple[list[list[str]], dict]:
    normalized = [[cell.strip() for cell in row] for row in rows]
    missing = sum(not cell for row in normalized for cell in row)
    empty_rows = sum(not any(row) for row in normalized)
    seen = set()
    result = []
    duplicates = 0
    incomplete_removed = 0
    for row in normalized:
        if not any(row):
            continue
        key = tuple(row)
        if key in seen:
            duplicates += 1
            continue
        seen.add(key)
        if drop_incomplete and not all(row):
            incomplete_removed += 1
            continue
        result.append(row)
    return result, {
        "input_rows": len(rows),
        "output_rows": len(result),
        "duplicates_removed": duplicates,
        "empty_rows_removed": empty_rows,
        "missing_cells": missing,
        "incomplete_rows_removed": incomplete_removed,
        "policy": {
            "trim": True,
            "deduplicate": True,
            "drop_incomplete": drop_incomplete,
        },
    }


def numeric(value: str, formato: str = "simple") -> float | None:
    """Convierte un texto en número según el formato detectado en su columna."""
    if not isinstance(value, str):
        return None
    texto = value.strip()
    if formato != "simple":
        texto = texto.replace("$", "").replace(" ", "")
    if formato == "es-CL":
        if not CHILENO.fullmatch(texto):
            return None
        texto = texto.replace(".", "").replace(",", ".")
    elif formato == "en-US" and INGLES.fullmatch(texto):
        texto = texto.replace(",", "")
    if not SIMPLE.fullmatch(texto):
        return None
    number = float(texto)
    return number if math.isfinite(number) and abs(number) <= 1e100 else None


def formato_columna(values: list[str], ambiguo: bool = True) -> str:
    """Decide cómo leer los números de una columna.

    «1.500» es ambiguo: si TODOS los valores con punto tienen forma de miles
    se lee a la chilena (mil quinientos). ``ambiguo=False`` se usa con Excel,
    donde el número llega ya interpretado.
    """
    if not ambiguo:
        return "simple"
    llenos = [v.strip().replace("$", "").replace(" ", "") for v in values if v.strip()]
    con_punto = [v for v in llenos if "." in v and (SIMPLE.fullmatch(v) or CHILENO.fullmatch(v))]
    if con_punto and all(MILES_CL.fullmatch(v.split(",")[0]) for v in con_punto):
        return "es-CL"
    cuenta = {f: sum(numeric(v, f) is not None for v in values) for f in ("simple", "es-CL", "en-US")}
    return max(cuenta, key=cuenta.get)


def profile(headers: list[str], rows: list[list[str]], ambiguo: bool = True) -> list[dict]:
    result = []
    for index, name in enumerate(headers):
        values = [row[index] for row in rows]
        formato = formato_columna(values, ambiguo)
        numbers = [n for value in values if (n := numeric(value, formato)) is not None]
        result.append(
            {
                "name": name,
                "missing": values.count(""),
                "unique": len(set(values)),
                "numeric_count": len(numbers),
                "format": formato if numbers else None,
                "sum": math.fsum(numbers) if numbers else None,
                "mean": math.fsum(numbers) / len(numbers) if numbers else None,
                "median": median(numbers) if numbers else None,
                "min": min(numbers) if numbers else None,
                "max": max(numbers) if numbers else None,
                "frequencies": [
                    {"value": value, "count": count}
                    for value, count in Counter(values).most_common(10)
                ],
            }
        )
    return result


def hallazgos(perfil: list[dict], report: dict) -> list[str]:
    """Problemas de calidad que conviene mirar antes de usar los datos."""
    total = report["output_rows"]
    notas = []
    if report["duplicates_removed"]:
        n = report["duplicates_removed"]
        notas.append(f"Quité {n} {'fila repetida' if n == 1 else 'filas repetidas'}: habrían inflado los totales.")
    for col in perfil:
        llenos = total - col["missing"]
        if total and col["missing"]:
            notas.append(f"«{col['name']}» tiene {col['missing']} de {total} valores vacíos ({round(100 * col['missing'] / total)} %).")
        if llenos and 0 < col["numeric_count"] < llenos and col["numeric_count"] >= llenos / 2:
            otros = llenos - col["numeric_count"]
            notas.append(f"«{col['name']}» parece numérica, pero {otros} {'valor no es un número y queda' if otros == 1 else 'valores no son números y quedan'} fuera de sumas y promedios.")
        if col["format"] == "es-CL":
            notas.append(f"Leí «{col['name']}» con formato chileno: punto para miles y coma para decimales.")
        if total > 1 and llenos == total and col["unique"] == 1:
            notas.append(f"«{col['name']}» tiene el mismo valor en todas las filas: no aporta para comparar.")
    return notas


# Un Excel en otro idioma separa por otro signo: «x;=1+1;» se partiría en dos
# celdas y la segunda sería una fórmula. Los números negativos se respetan.
FORMULA_INTERNA = re.compile(
    r"""([;,|\t\r\n][\s"]*)(?=[=+\-@])(?!-[\d.,]*\d\s*(?:[;,|\t\r\n]|$))"""
)


def export_csv(headers: list[str], rows: list[list[str]], delimiter: str = ",") -> str:
    def safe(value: str) -> str:
        # Un número negativo no es una fórmula: anteponerle «'» lo volvía texto.
        if re.fullmatch(r"-?[\d.,]*\d", value):
            return value
        value = FORMULA_INTERNA.sub(r"\1'", value)
        # Spreadsheet programs may interpret these prefixes even in quoted CSV cells.
        return (
            "'" + value
            if value.lstrip().startswith(("=", "+", "-", "@"))
            or value.startswith(("\t", "\r", "\n"))
            else value
        )

    stream = io.StringIO(newline="")
    writer = csv.writer(stream, delimiter=delimiter)
    writer.writerow([safe(cell) for cell in headers])
    writer.writerows([[safe(cell) for cell in row] for row in rows])
    return stream.getvalue()
