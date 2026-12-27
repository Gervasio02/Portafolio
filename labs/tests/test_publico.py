import json
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.publico import resumir_disponibilidad, resumir_publico

ORIGEN = {"Origin": "https://gervasio.sbs", "Content-Type": "text/plain"}


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("PANEL_CLAVE", "clave-de-prueba")
    monkeypatch.setenv("RATE_LIMIT", "off")
    monkeypatch.delenv("ANALITICA_DB_URL", raising=False)
    monkeypatch.delenv("CONTACTO_WEBHOOK", raising=False)
    return TestClient(create_app(str(tmp_path / "p.db"), targets={"demo": "http://x"}))


def mensaje(**cambios):
    base = {"nombre": "Ana Pérez", "correo": "ana@ejemplo.cl", "tipo": "proyecto", "mensaje": "Necesito una app para mi inventario\ncon dos bodegas."}
    base.update(cambios)
    return json.dumps(base)


def test_contacto_guarda_y_aparece_en_el_panel(client):
    r = client.post("/api/contacto", content=mensaje(), headers=ORIGEN)
    assert r.status_code == 201
    assert r.headers["access-control-allow-origin"] == "https://gervasio.sbs"
    panel = client.get("/api/panel/resumen", headers={"Authorization": "Bearer clave-de-prueba", "Origin": "https://gervasio.sbs"}).json()
    assert panel["mensajes"][0]["correo"] == "ana@ejemplo.cl"
    assert "\n" in panel["mensajes"][0]["mensaje"]


def test_contacto_explica_cada_error(client):
    r = client.post("/api/contacto", content=mensaje(nombre="", correo="no-es-correo", tipo="otro", mensaje="hola"), headers=ORIGEN)
    assert r.status_code == 422
    assert set(r.json()["errores"]) == {"nombre", "correo", "tipo", "mensaje"}


def test_contacto_rechaza_otros_origenes_y_bots(client):
    assert client.post("/api/contacto", content=mensaje(), headers={"Origin": "https://malo.example"}).status_code == 403
    # El campo trampa lleno responde sin guardar nada.
    assert client.post("/api/contacto", content=mensaje(sitio_web="http://spam"), headers=ORIGEN).status_code == 204
    panel = client.get("/api/panel/resumen", headers={"Authorization": "Bearer clave-de-prueba"}).json()
    assert panel["mensajes"] == []


def test_medicion_y_disponibilidad(client):
    for ok, ms in [(True, 180), (True, 9000), (False, None)]:
        r = client.post("/api/publico/medicion", content=json.dumps({"servicio": "taskflow", "ok": ok, "ms": ms}), headers=ORIGEN)
        assert r.status_code == 204
    assert client.post("/api/publico/medicion", content=json.dumps({"servicio": "otro", "ok": True, "ms": 1}), headers=ORIGEN).status_code == 422
    datos = client.get("/api/publico/disponibilidad", headers={"Origin": "https://gervasio.sbs"}).json()
    tf = datos["servicios"]["taskflow"]
    assert tf["mediciones"] == 3
    assert tf["disponibilidad"] == 66.7
    assert tf["arranques_en_frio"] == 1
    assert tf["mediana_ms"] == 180
    assert len(tf["dias"]) == 30


def test_medicion_en_lote_cuenta_una_vez_por_servicio(client):
    lote = {"mediciones": [
        {"servicio": "snake", "ok": True, "ms": 250},
        {"servicio": "snake", "ok": True, "ms": 260},
        {"servicio": "labs", "ok": False, "ms": 0},
    ]}
    assert client.post("/api/publico/medicion", content=json.dumps(lote), headers=ORIGEN).status_code == 204
    servicios = client.get("/api/publico/disponibilidad", headers={"Origin": "https://gervasio.sbs"}).json()["servicios"]
    assert servicios["snake"]["mediciones"] == 1
    assert servicios["labs"]["disponibilidad"] == 0
    malo = {"mediciones": [{"servicio": "snake", "ok": True, "ms": 1}, {"servicio": "otro", "ok": True, "ms": 1}]}
    assert client.post("/api/publico/medicion", content=json.dumps(malo), headers=ORIGEN).status_code == 422
    assert client.post("/api/publico/medicion", content=json.dumps({"mediciones": []}), headers=ORIGEN).status_code == 422


def test_mide_todas_las_apps_que_registra_la_portada(client):
    # Un servicio desconocido hace rechazar el lote completo de la visita.
    registro = Path(__file__).resolve().parents[2] / "portal" / "apps.js"
    if not registro.exists():
        pytest.skip("Laboratorios está fuera del repositorio completo")
    servicios = set(re.findall(r'salud: `\$\{azure\("([a-z]+)"\)', registro.read_text(encoding="utf-8")))
    assert "modernizador" in servicios
    lote = {"mediciones": [{"servicio": s, "ok": True, "ms": 200} for s in sorted(servicios)]}
    assert client.post("/api/publico/medicion", content=json.dumps(lote), headers=ORIGEN).status_code == 204


def test_metricas_publicas_no_exponen_sesiones(client):
    vista = {"tipo": "vista", "ruta": "/", "sesion": "sesion-secreta-1", "dispositivo": "movil", "idioma": "es-CL"}
    assert client.post("/api/visitas", content=json.dumps(vista), headers=ORIGEN).status_code == 204
    texto = client.get("/api/publico/metricas").text
    assert "sesion-secreta-1" not in texto
    datos = json.loads(texto)
    assert datos["vistas"] == 1 and datos["visitantes"] == 1


def test_resumenes_puros():
    ahora = datetime(2026, 12, 12, 15, tzinfo=timezone.utc)
    hace = lambda d: (ahora - timedelta(days=d)).isoformat()
    filas = [{"creado": hace(0), "servicio": "snake", "ok": 1, "ms": 100}, {"creado": hace(40), "servicio": "snake", "ok": 0, "ms": None}]
    assert resumir_disponibilidad(filas, ahora=ahora)["servicios"]["snake"]["mediciones"] == 1
    eventos = [
        {"creado": hace(1), "tipo": "vista", "ruta": "/panel/", "sesion": "a", "dispositivo": "movil", "destino": ""},
        {"creado": hace(1), "tipo": "vista", "ruta": "/", "sesion": "b", "dispositivo": "", "destino": ""},
    ]
    datos = resumir_publico(eventos, ahora=ahora)
    assert all(not p["ruta"].startswith("/panel") for p in datos["paginas"])
    assert datos["vistas"] == 2
