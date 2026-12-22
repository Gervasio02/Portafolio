"""Archivos pequeños que piden mucho: tiempo, memoria y turnos acotados."""

import io
import threading
import time
import zlib

import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook

from app import aparte, data, documents, main
from app.data import export_csv, ingest
from app.main import create_app
from app.turnos import Presupuesto


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("LABS_GUEST_MODE", "on")
    monkeypatch.setenv("RATE_LIMIT", "off")
    return TestClient(create_app(str(tmp_path / "r.db"), targets={"demo": "http://x"}))


def invitado(client):
    return {"Authorization": "Bearer " + client.post("/api/guest").json()["token"]}


def pdf(contenido: bytes) -> bytes:
    """PDF mínimo de una página con el contenido comprimido."""
    flujo = zlib.compress(contenido, 9)
    objetos = [
        b"<</Type/Catalog/Pages 2 0 R>>",
        b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
        b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
        b"<</Length %d/Filter/FlateDecode>>stream\n" % len(flujo) + flujo + b"\nendstream",
        b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    ]
    salida, lugares = bytearray(b"%PDF-1.4\n"), []
    for i, objeto in enumerate(objetos, 1):
        lugares.append(len(salida))
        salida += b"%d 0 obj" % i + objeto + b"endobj\n"
    inicio = len(salida)
    salida += b"xref\n0 6\n0000000000 65535 f \n" + b"".join(b"%010d 00000 n \n" % x for x in lugares)
    return bytes(salida + b"trailer<</Size 6/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF" % inicio)


def excel(filas, columnas, valor) -> bytes:
    libro = Workbook(write_only=True)
    hoja = libro.create_sheet()
    hoja.append([f"c{i}" for i in range(columnas)])
    for i in range(filas):
        hoja.append([valor(i)] * columnas)
    salida = io.BytesIO()
    libro.save(salida)
    return salida.getvalue()


def test_pdf_normal_se_lee_en_el_proceso_aparte():
    texto, metodo = documents.extract_file(pdf(b"BT /F1 12 Tf 50 700 Td (Folio: 77) Tj ET"), "a.pdf")
    assert "Folio: 77" in texto and "PDF" in metodo


def test_pdf_que_se_infla_se_rechaza_antes_de_interpretarlo(monkeypatch):
    bomba = pdf(b"BT (x) Tj ET\n" * 100_000)  # 1,3 MB en pocos KB
    assert len(bomba) < 10_000
    from pypdf import PageObject

    monkeypatch.setattr(PageObject, "extract_text", lambda *_: pytest.fail("no debía interpretarse"))
    with pytest.raises(ValueError, match="demasiado complejo"):
        documents.texto_pdf(bomba)


def test_pdf_lento_se_corta_y_el_proceso_muere(monkeypatch):
    procesos = []
    original = aparte.subprocess.Popen

    class Espia(original):
        def __init__(self, *a, **k):
            super().__init__(*a, **k)
            procesos.append(self)

    monkeypatch.setattr(aparte.subprocess, "Popen", Espia)
    monkeypatch.setattr(documents, "SEGUNDOS_PDF", 0.05)
    with pytest.raises(ValueError, match="tardó más"):
        documents.extract_file(pdf(b"BT (x) Tj ET"), "a.pdf")
    assert procesos[0].poll() is not None


def test_el_proceso_aparte_no_recibe_claves(monkeypatch):
    monkeypatch.setenv("PANEL_CLAVE", "secreta")
    vistos = {}

    def falso(*_, env, **__):
        vistos.update(env)
        raise aparte.subprocess.TimeoutExpired("x", 1)

    monkeypatch.setattr(aparte.subprocess, "run", falso)
    with pytest.raises(ValueError):
        aparte.ejecutar("pdf", b"", 1, "lento", "roto")
    assert "PANEL_CLAVE" not in vistos and any(k.upper() == "PATH" for k in vistos)


def test_excel_pequeno_con_texto_repetido_se_corta(client):
    libro = excel(100, 64, lambda i: "a" * 3990 + str(i % 3))
    assert len(libro) < 100_000  # se expandiría a 25 millones de caracteres
    r = client.post("/api/datasets?filename=a.xlsx", content=libro, headers=invitado(client))
    assert r.status_code == 422 and "demasiado texto" in r.json()["detail"]


def test_el_tope_de_texto_corta_dentro_del_ciclo(monkeypatch):
    monkeypatch.setattr(data, "MAX_CARACTERES", 50)
    filas = []
    original = data._agregar
    monkeypatch.setattr(data, "_agregar", lambda t, r, s: filas.append(r) or original(t, r, s))
    with pytest.raises(ValueError, match="demasiado texto"):
        ingest(b"a\n" + b"0123456789\n" * 500, "x.csv")
    assert len(filas) == 6


def test_lectura_ocupada_responde_503_sin_detener_health(client):
    sesion = invitado(client)
    turno = client.app.state.turno_lectura
    turno.espera = 0.3
    turno._libre.acquire()
    try:
        respuestas = []
        hilos = [
            threading.Thread(target=lambda: respuestas.append(
                client.post("/api/documents/upload?filename=a.png", content=b"x", headers=sesion)))
            for _ in range(5)
        ]
        [h.start() for h in hilos]
        assert client.get("/health").status_code == 200
        [h.join() for h in hilos]
        assert [r.status_code for r in respuestas] == [503] * 5
        assert all(r.headers["retry-after"] == "5" for r in respuestas)
        # Un TXT no usa ese turno.
        assert client.post("/api/documents/upload?filename=a.txt", content=b"Folio: 1", headers=sesion).status_code == 201
    finally:
        turno._libre.release()
    # Al liberarse vuelve a atender, también después de un error.
    for _ in range(2):
        assert client.post("/api/documents/upload?filename=a.png", content=b"x", headers=sesion).status_code == 422


def test_esperar_el_turno_dura_dos_segundos_como_maximo(client):
    assert client.app.state.turno_lectura.espera <= 2


@pytest.mark.parametrize("celda, segura", [
    ("x;=1+1;", "x;'=1+1;"),
    ("x\t@SUM(A1)", "x\t'@SUM(A1)"),
    ("x; +1+1", "x; '+1+1"),
    ('x;"=1+1"', 'x;"\'=1+1"'),
    ("x;-1+1", "x;'-1+1"),
    ("x\n=1", "x\n'=1"),
    ("10;-5,5;8", "10;-5,5;8"),
    ("-1.500", "-1.500"),
    ("correo a=b", "correo a=b"),
])
def test_formula_escondida_tras_otro_separador(celda, segura):
    import csv

    for separador in ",;":
        salida = export_csv(["a"], [[celda]], separador)
        assert list(csv.reader(io.StringIO(salida, newline=""), delimiter=separador))[1] == [segura]


def test_una_planilla_grande_se_envia_de_a_trozos_e_intacta(client):
    sesion = invitado(client)
    filas = "".join(f"{i};ñandú «{i}» {'z' * 60}\n" for i in range(4000)).encode()
    creada = client.post("/api/datasets?filename=a.csv", content=b"n;t\n" + filas, headers=sesion).json()
    assert len(creada["rows"]) == 4000 and creada["rows"][-1][1].startswith("ñandú «3999»")
    trozos = []
    with client.stream("GET", f"/api/datasets/{creada['id']}", headers=sesion) as r:
        trozos = [len(t) for t in r.iter_raw()]
    assert len(trozos) > 2 and max(trozos) <= 256 * 1024
    assert client.get(f"/api/datasets/{creada['id']}", headers=sesion).json() == creada
    assert client.get(f"/api/datasets/{creada['id']}", headers=invitado(client)).status_code == 404


def test_subidas_y_descargas_tienen_presupuesto_y_lo_devuelven(client):
    sesion = invitado(client)
    ident = client.post("/api/datasets?filename=a.csv", content=b"a\n1\n", headers=sesion).json()["id"]
    estado = client.app.state
    for presupuesto, pedir in (
        (estado.descargas, lambda: client.get(f"/api/datasets/{ident}/export", headers=sesion)),
        (estado.subidas, lambda: client.post("/api/datasets?filename=b.csv", content=b"a\n2\n", headers=sesion)),
    ):
        assert presupuesto.usado == 0
        presupuesto.maximo = 1
        lleno = pedir()
        assert lleno.status_code == 503 and lleno.headers["retry-after"]
        assert presupuesto.usado == 0
        presupuesto.maximo = 1000
        assert pedir().status_code in (200, 201)
        assert presupuesto.usado == 0


def test_leer_planillas_tiene_limite_por_minuto(tmp_path, monkeypatch):
    monkeypatch.setenv("LABS_GUEST_MODE", "on")
    monkeypatch.delenv("RATE_LIMIT", raising=False)
    cliente = TestClient(create_app(str(tmp_path / "l.db"), targets={"demo": "http://x"}))
    ip = {"X-Forwarded-For": "8.8.4.4"}
    codigos = [cliente.get("/api/datasets", headers=ip).status_code for _ in range(121)]
    assert codigos[-1] == 429 and 429 not in codigos[:-1]
    assert cliente.get("/health", headers=ip).status_code == 200


def test_las_subidas_no_dejan_sin_servicio_a_la_portada(client):
    client.app.state.subidas.maximo = 0
    respuesta = client.post(
        "/api/contacto",
        json={"nombre": "Prueba", "correo": "prueba@example.com", "mensaje": "Un mensaje de prueba."},
    )
    assert respuesta.status_code != 503
    assert client.app.state.subidas.usado == 0
