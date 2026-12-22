"""Límites, permisos y entradas hostiles de los laboratorios."""

import io
import json
import sqlite3
import zipfile

import pytest
from fastapi.testclient import TestClient

from app import main
from app.main import create_app

PORTADA = {"Origin": "https://gervasio.sbs"}
CLAVE = {"Authorization": "Bearer clave-de-prueba-larga"}
FACTURA = "Proveedor: Ficticio\nRUT: 12.345.678-5\nFolio: {folio}\nFecha: 2026-11-23\nNeto: 100\nIVA: 19\nTotal: 119"


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("LABS_GUEST_MODE", "on")
    monkeypatch.setenv("PANEL_CLAVE", "clave-de-prueba-larga")
    monkeypatch.setenv("ANALITICA_GEO", "off")
    for nombre in ("ANALITICA_DB_URL", "LABS_USER_TOKENS", "LABS_ACCESS_TOKEN", "PANEL_ORIGENES", "RATE_LIMIT"):
        monkeypatch.delenv(nombre, raising=False)
    return TestClient(create_app(str(tmp_path / "s.db"), targets={"demo": "http://x"}))


def invitado(client, ip="8.8.8.8"):
    datos = client.post("/api/guest", headers={"X-Forwarded-For": ip}).json()
    return datos["owner"], {"Authorization": "Bearer " + datos["token"]}


def test_falsear_la_ip_no_evita_el_bloqueo_del_panel(client):
    def intento(falsa):
        return client.get(
            "/api/panel/resumen",
            headers={"Authorization": "Bearer mala", "X-Forwarded-For": f"{falsa}, 200.1.2.3"},
        ).status_code

    assert [intento(f"9.9.9.{i}") for i in range(6)] == [401] * 5 + [429]
    # Un proxy interno al final no confunde: se toma la última IP pública.
    r = client.get("/api/panel/resumen", headers={**CLAVE, "X-Forwarded-For": "200.1.2.3, 10.0.0.4"})
    assert r.status_code == 429
    # Otra conexión sigue entrando con la clave correcta.
    assert client.get("/api/panel/resumen", headers={**CLAVE, "X-Forwarded-For": "200.9.9.9"}).status_code == 200


def test_la_misma_red_ipv6_comparte_el_limite(client):
    codigos = [
        client.get(
            "/api/panel/resumen",
            headers={"Authorization": "Bearer x", "X-Forwarded-For": f"2800:300:1:2::{i + 1}"},
        ).status_code
        for i in range(6)
    ]
    assert codigos[-1] == 429


@pytest.mark.parametrize("ruta", ["/api/visitas", "/api/publico/medicion", "/api/contacto", "/api/asistente/preguntas"])
@pytest.mark.parametrize("cuerpo", [b"[1]", b"5", b"\xff\xfe", b"[" * 900, b"null"])
def test_json_hostil_nunca_es_error_interno(client, ruta, cuerpo):
    assert client.post(ruta, content=cuerpo, headers=PORTADA).status_code in (400, 422)


def test_numeros_infinitos_y_referentes_rotos(client):
    base = {"ruta": "/", "sesion": "12345678"}
    r = client.post("/api/visitas", content=json.dumps({**base, "tipo": "vista", "referente": "http://[mal"}), headers=PORTADA)
    assert r.status_code == 204
    r = client.post("/api/visitas", content='{"tipo":"salida","ruta":"/","sesion":"12345678","duracion":Infinity}', headers=PORTADA)
    assert r.status_code == 204
    r = client.post("/api/publico/medicion", content='{"servicio":"snake","ok":true,"ms":Infinity}', headers=PORTADA)
    assert r.status_code == 422
    clic = {**base, "tipo": "clic", "destino": "http://[mal"}
    assert client.post("/api/visitas", content=json.dumps(clic), headers=PORTADA).status_code == 204
    assert client.get("/api/panel/resumen", headers=CLAVE).status_code == 200


def test_las_rutas_publicas_cortan_cuerpos_grandes(client):
    for ruta in ("/api/visitas", "/api/contacto", "/api/asistente/preguntas"):
        assert client.post(ruta, content=b"x" * 50_000, headers=PORTADA).status_code == 413


def test_equivocarse_en_el_formulario_no_gasta_los_envios(client):
    malo = json.dumps({"nombre": "", "correo": "x", "tipo": "empleo", "mensaje": ""})
    bueno = json.dumps({"nombre": "Ana", "correo": "ana@ejemplo.cl", "tipo": "empleo", "mensaje": "Un mensaje de prueba bien largo"})
    for _ in range(8):
        assert client.post("/api/contacto", content=malo, headers=PORTADA).status_code == 422
    codigos = [client.post("/api/contacto", content=bueno, headers=PORTADA).status_code for _ in range(6)]
    assert codigos == [201] * 5 + [429]


def test_cupos_borrado_y_aislamiento(client, monkeypatch):
    monkeypatch.setitem(main.CUPOS, "datasets", 2)
    _, a = invitado(client)
    _, b = invitado(client)
    ids = [client.post("/api/datasets", content=b"x\n1\n", headers=a).json()["id"] for _ in range(2)]
    lleno = client.post("/api/datasets", content=b"x\n1\n", headers=a)
    assert lleno.status_code == 409 and "tope" in lleno.json()["detail"]
    # El cupo de una persona no afecta a otra, ni puede borrar lo ajeno.
    assert client.post("/api/datasets", content=b"x\n1\n", headers=b).status_code == 201
    assert client.delete(f"/api/datasets/{ids[0]}", headers=b).status_code == 404
    assert client.delete(f"/api/datasets/{ids[0]}", headers=a).status_code == 200
    assert client.post("/api/datasets", content=b"x\n1\n", headers=a).status_code == 201
    assert client.delete("/api/session", headers=a).status_code == 200
    assert client.get("/api/datasets", headers=a).status_code == 401
    assert len(client.get("/api/datasets", headers=b).json()) == 1


def test_espacio_por_visitante(client, monkeypatch):
    monkeypatch.setattr(main, "MAX_BYTES_PROPIOS", 1000)
    _, a = invitado(client)
    r = client.post("/api/datasets", content=b"x\n" + b"\n".join(b"%d" % i for i in range(500)), headers=a)
    assert r.status_code == 409 and "espacio" in r.json()["detail"]


def test_administracion_exige_la_clave_en_el_servidor(client):
    owner, sesion = invitado(client)
    client.post("/api/documents", json={"text": FACTURA.format(folio="secreto-77")}, headers=sesion)
    rutas = [
        ("GET", "/api/panel/laboratorios"),
        ("POST", "/api/panel/laboratorios/purgar"),
        ("DELETE", f"/api/panel/laboratorios/sesiones/{owner}"),
        ("DELETE", "/api/panel/mensajes/1"),
        ("POST", "/api/panel/mensajes/1/leido"),
    ]
    for i, (metodo, ruta) in enumerate(rutas):
        ip = {"X-Forwarded-For": f"200.5.5.{i}"}
        assert client.request(metodo, ruta, headers=ip).status_code == 401
        assert client.request(metodo, ruta, headers={**sesion, **ip}).status_code == 401
    respuesta = client.get("/api/panel/laboratorios", headers=CLAVE)
    datos = respuesta.json()
    assert datos["vigentes"] == 1 and datos["sesiones"][0]["documents"] == 1
    assert "secreto-77" not in respuesta.text  # tamaños, nunca contenido
    assert client.delete(f"/api/panel/laboratorios/sesiones/{owner}", headers=CLAVE).status_code == 200
    assert client.get("/api/documents", headers=sesion).status_code == 401
    assert client.delete("/api/panel/laboratorios/sesiones/local-demo", headers=CLAVE).status_code == 404


def test_panel_marca_y_borra_mensajes_desde_la_portada(client):
    cuerpo = json.dumps({"nombre": "Ana", "correo": "ana@ejemplo.cl", "tipo": "empleo", "mensaje": "Un mensaje de prueba bien largo"})
    client.post("/api/contacto", content=cuerpo, headers=PORTADA)
    desde_portada = {**CLAVE, **PORTADA}
    ident = client.get("/api/panel/resumen", headers=desde_portada).json()["mensajes"][0]["id"]
    assert client.post(f"/api/panel/mensajes/{ident}/leido", headers=desde_portada).json()["leido"] is True
    ajeno = client.delete(f"/api/panel/mensajes/{ident}", headers={**CLAVE, "Origin": "https://malo.example"})
    assert ajeno.status_code == 403
    previa = client.options(f"/api/panel/mensajes/{ident}", headers=PORTADA)
    assert "DELETE" in previa.headers["access-control-allow-methods"]
    assert client.delete(f"/api/panel/mensajes/{ident}", headers=desde_portada).status_code == 200
    assert client.get("/api/panel/resumen", headers=desde_portada).json()["mensajes"] == []


def test_archivos_danados_o_disfrazados(client):
    from openpyxl import Workbook

    _, a = invitado(client)
    original = io.BytesIO()
    Workbook().save(original)
    roto = io.BytesIO()
    with zipfile.ZipFile(original) as z, zipfile.ZipFile(roto, "w") as y:
        for i in z.infolist():
            y.writestr(i.filename, b"<roto" if i.filename.endswith("sheet1.xml") else z.read(i.filename))
    for nombre, cuerpo in {"a.xlsx": roto.getvalue(), "b.xlsx": b"PK\x03\x04nada", "c.csv": b'a,b\n"1,2\n'}.items():
        r = client.post("/api/datasets", params={"filename": nombre}, content=cuerpo, headers=a)
        assert r.status_code == 422, nombre
    for nombre, cuerpo in {"a.pdf": b"%PDF-1.7 roto", "b.png": b"GIF89a....", "c.svg": b"<svg/>"}.items():
        r = client.post("/api/documents/upload", params={"filename": nombre}, content=cuerpo, headers=a)
        assert r.status_code == 422, nombre
        assert isinstance(r.json()["detail"], str)


def test_errores_de_validacion_en_espanol(client):
    _, a = invitado(client)
    assert client.post("/api/documents", json={"text": ""}, headers=a).json()["detail"] == "El texto es obligatorio."
    r = client.post("/api/cloudops/incidents", json={"service": "demo", "description": "abc"}, headers=a)
    assert r.json()["detail"] == "La descripción necesita al menos 5 caracteres."


def test_paginas_y_cabeceras(client):
    for ruta in ("/", "/datalab", "/docflow", "/cloudops", "/admin", "/docs"):
        r = client.get(ruta)
        assert r.status_code == 200 and "frame-ancestors 'none'" in r.headers["content-security-policy"]
        # Nada externo: la política de seguridad lo bloquearía.
        assert 'src="http' not in r.text and "cdn." not in r.text
    assert client.get("/no-existe").status_code == 404


def test_health_se_lee_desde_otro_dominio_y_solo_esa_ruta(client):
    otro = {"Origin": "https://gervasio.sbs"}
    r = client.get("/health", headers=otro)
    assert (r.status_code, r.json()) == (200, {"status": "ok"})
    assert r.headers["access-control-allow-origin"] == "*"
    for ruta in ("/", "/docs", "/api/session", "/api/datasets", "/api/panel/laboratorios"):
        assert client.get(ruta, headers=otro).headers.get("access-control-allow-origin") != "*"


def test_health_con_la_base_caida_responde_503_legible_y_sin_detalles(tmp_path, monkeypatch):
    monkeypatch.setenv("LABS_GUEST_MODE", "on")
    cliente = TestClient(create_app(str(tmp_path / "s.db"), targets={"demo": "http://x"}))

    def rota(*_, **__):
        raise sqlite3.OperationalError("C:/ruta/secreta.db")

    monkeypatch.setattr("app.main.sqlite3.connect", rota)
    r = cliente.get("/health")
    assert (r.status_code, r.json()) == (503, {"status": "error"})
    assert r.headers["access-control-allow-origin"] == "*"
