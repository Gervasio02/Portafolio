"""Lectura de números, fechas y facturas al estilo chileno."""

import pytest
from fastapi.testclient import TestClient

from app.data import clean, export_csv, hallazgos, ingest, numeric, profile
from app.documents import extract, validate
from app.main import create_app


@pytest.fixture
def client(tmp_path):
    return TestClient(create_app(str(tmp_path / "q.db"), targets={"demo": "http://x"}))


def columna(valores, **extra):
    return profile(["v"], [[v] for v in valores], **extra)[0]


@pytest.mark.parametrize(
    "valores,suma,formato",
    [
        (["1.500", "2.000", "300"], 3800, "es-CL"),
        (["$1.500", "$ 2.000,5"], 3500.5, "es-CL"),
        (["1,5", "2,25"], 3.75, "es-CL"),
        (["1.5", "2.25"], 3.75, "simple"),
        (["0.125", "0.250"], 0.375, "simple"),
        (["1.500", "2.5"], 4.0, "simple"),
        (["1,500.50", "2,000.00"], 3500.5, "en-US"),
        (["-5", "1e3"], 995, "simple"),
    ],
)
def test_formato_de_numeros(valores, suma, formato):
    datos = columna(valores)
    assert (datos["sum"], datos["format"]) == (pytest.approx(suma), formato)


def test_textos_que_parecen_numeros():
    for texto in ("1_000", "nan", "inf", "", "١٢", "12-5", "1.2.3", None):
        assert numeric(texto) is None
    assert columna(["1.500"], ambiguo=False)["sum"] == 1.5  # Excel ya lo interpretó


def test_csv_de_excel_en_chile():
    crudo = "región;monto\nÑuñoa;1.500\n\n\n".encode("cp1252")
    assert ingest(crudo, "ventas.csv") == (["región", "monto"], [["Ñuñoa", "1.500"]])
    # El separador se decide por el encabezado, sin contar lo que va entre comillas.
    assert ingest(b'"a,b,c";d\n1;2\n', "x.csv")[0] == ["a,b,c", "d"]
    with pytest.raises(ValueError, match="La fila 3 tiene 3 columnas"):
        ingest(b"a,b\n1,2\n1,2,3\n", "x.csv")


def test_fechas_de_excel_sin_hora():
    from datetime import date, datetime
    from io import BytesIO

    from openpyxl import Workbook

    libro = Workbook()
    libro.active.append(["fecha"])
    libro.active.append([datetime(2026, 1, 2)])
    libro.active.append([date(2026, 1, 3)])
    libro.active.append([datetime(2026, 1, 4, 8, 30)])
    archivo = BytesIO()
    libro.save(archivo)
    assert ingest(archivo.getvalue(), "x.xlsx")[1] == [["2026-01-02"], ["2026-01-03"], ["2026-01-04 08:30:00"]]


def test_exportar_conserva_negativos_y_neutraliza_formulas(client):
    texto = export_csv(["a"], [["-5"], ["-1.500,5"], ["-1+cmd|x"], ["@SUM(1)"]])
    assert texto.splitlines() == ["a", "-5", '"-1.500,5"', "'-1+cmd|x", "'@SUM(1)"]
    ident = client.post("/api/datasets", content="región,n\nÑuble,1\n".encode()).json()["id"]
    excel = client.get(f"/api/datasets/{ident}/export?excel=true").content
    assert excel.startswith("\ufeffregión;n".encode())


def test_hallazgos_explican_la_calidad():
    filas, informe = clean([["A", "10"], ["A", "10"], ["B", "x"], ["C", ""], ["D", "7"]], False)
    notas = " ".join(hallazgos(profile(["zona", "monto"], filas), informe))
    assert "1 fila repetida" in notas and "1 de 4 valores vacíos (25 %)" in notas and "no es un número" in notas


def test_consulta_mediana_con_filtro_y_formato_chileno(client):
    ident = client.post("/api/datasets", content=b"z;m\nA;1.000\nA;3.000\nA;8.000\nB;5.000\n").json()["id"]
    r = client.post(f"/api/datasets/{ident}/query", json={"group_by": "z", "metric": "m", "operation": "median", "equals": {"z": "A"}})
    assert r.json()["results"] == [{"group": "A", "value": 3000.0, "rows": 3, "numeric_values": 3}]


def test_etiquetas_habituales_de_una_factura():
    campos = extract(
        "Razón Social: Uno SpA\nR.U.T.: 12.345.678-5\nFactura N°: 88\nFecha de emisión: 5/3/2026\n"
        "Monto neto: $ 150\nIVA (19%): 29\nTotal a pagar: 179\nRUT: 11.111.111-1"
    )
    assert campos == {"supplier": "Uno SpA", "rut": "12345678-5", "folio": "88", "date": "2026-03-05", "net": 150, "tax": 29, "total": 179}
    assert validate(campos) == []  # 28,5 se redondea a 29


def test_validacion_explica_el_motivo():
    campos = {"supplier": "X", "rut": "12345678-9", "folio": "1", "date": "2026-02-30", "net": 1000, "tax": 100, "total": 1200}
    texto = " ".join(validate(campos))
    for parte in ("dígito verificador", "fecha no existe", "suma $1.100", "19 % del neto es $190"):
        assert parte in texto
    assert "futuro" in " ".join(validate({**campos, "date": "2999-01-01"}))


def test_folio_repetido_avisa_y_no_se_puede_aprobar(client):
    base = "Proveedor: X\nRUT: 12.345.678-5\nFolio: 10\nFecha: 2026-01-05\nNeto: 100\nIVA: 19\nTotal: 119"
    primera = client.post("/api/documents", json={"text": base}).json()
    copia = client.post("/api/documents", json={"text": base + "\nNota: reenviada"}).json()
    assert "Posible pago doble" in copia["issues"][0]
    cuerpo = {"fields": copia["fields"], "decision": "approved", "reason": "ok"}
    r = client.post(f"/api/documents/{copia['id']}/review", json=cuerpo)
    assert r.status_code == 422 and "pago doble" in r.json()["detail"]
    assert client.post(f"/api/documents/{copia['id']}/review", json={**cuerpo, "decision": "rejected"}).status_code == 200
    # Rechazada la copia, la original se aprueba; la revisión acepta formato chileno.
    campos = {**primera["fields"], "rut": "12.345.678-5", "date": "05-01-2026", "net": "$100"}
    r = client.post(f"/api/documents/{primera['id']}/review", json={"fields": campos, "decision": "approved", "reason": "ok"})
    assert r.status_code == 200 and r.json()["fields"]["net"] == 100 and r.json()["fields"]["date"] == "2026-01-05"
    assert client.delete(f"/api/documents/{primera['id']}").status_code == 200
    assert client.get(f"/api/documents/{primera['id']}").status_code == 404


def test_una_app_dormida_no_ensucia_la_latencia(client, monkeypatch):
    import httpx

    def caida(*a, **k):
        assert k["timeout"] >= 20  # el arranque en frío tarda unos 20 s
        raise httpx.ConnectTimeout("x")

    monkeypatch.setattr(httpx, "get", caida)
    resumen = client.post("/api/cloudops/check").json()["summary"][0]
    assert resumen["last_success"] is False and resumen["average_latency_ms"] is None
    repetida = client.post("/api/cloudops/check")
    assert repetida.status_code == 429 and "Podrás repetirlo" in repetida.json()["detail"]
    assert int(repetida.headers["retry-after"]) <= 60
