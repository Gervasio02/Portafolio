import time
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from app import limites, seguridad
from app.main import app


@pytest.fixture
def activo(monkeypatch):
    monkeypatch.setenv("RATE_LIMIT", "on")
    monkeypatch.setattr(limites, "limitador", limites.Limitador())
    return TestClient(app)


def registrar(client, nombre, ip):
    return client.post(
        "/auth/register",
        json={"username": nombre, "password": "clave-segura-1"},
        headers={"X-Forwarded-For": ip, "Origin": "http://localhost:5173"},
    )


def test_limita_registros_por_ip(activo):
    respuestas = [registrar(activo, f"limite_{i}", "203.0.113.7") for i in range(6)]
    assert [r.status_code for r in respuestas] == [200] * 5 + [429]
    ultima = respuestas[-1]
    assert 1 <= int(ultima.headers["retry-after"]) <= 60
    assert "segundos" in ultima.json()["detail"]
    # El 429 también lleva CORS y seguridad: si no, el navegador oculta el motivo.
    assert ultima.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert ultima.headers["x-frame-options"] == "DENY"
    # Otra IP no queda afectada.
    assert registrar(activo, "limite_otra", "203.0.113.8").status_code == 200


def test_inventar_la_ip_no_salta_el_limite(activo):
    codigos = [
        registrar(activo, f"falsa_{i}", f"9.9.9.{i}, 203.0.113.9").status_code
        for i in range(6)
    ]
    assert codigos[-1] == 429


def entrar(client, clave, ip):
    return client.post(
        "/auth/login",
        json={"username": "duena", "password": clave},
        headers={"X-Forwarded-For": ip},
    ).status_code


def test_nadie_puede_dejar_afuera_a_otra_persona(activo, monkeypatch):
    monkeypatch.setattr(limites, "REGLAS", [])
    assert registrar(activo, "duena", "203.0.113.20").status_code == 200
    ataque = [entrar(activo, f"intento-{i:04}", "198.51.100.1") for i in range(11)]
    assert ataque == [401] * 10 + [429]
    # Entrar bien no consume cupo, y el ataque no afecta a otra dirección.
    assert [entrar(activo, "clave-segura-1", "203.0.113.20") for _ in range(12)] == [
        200
    ] * 12


def test_una_red_ipv6_cuenta_como_una_ip():
    assert limites.red("2001:db8::1") == limites.red("2001:db8::ffff:2")
    assert limites.red("2001:db8::1") != limites.red("2001:db8:0:1::1")
    assert limites.red("203.0.113.7") == "203.0.113.7"


def test_los_hashes_van_de_a_uno(client, monkeypatch):
    activos, maximo = [], []

    def lento(clave, _):
        activos.append(1)
        maximo.append(len(activos))
        time.sleep(0.02)
        activos.pop()
        return False

    monkeypatch.setattr(seguridad.hasher, "verify", lento)
    datos = {"username": "nadie", "password": "clave-segura-1"}
    with ThreadPoolExecutor(6) as grupo:
        list(grupo.map(lambda _: client.post("/auth/login", json=datos), range(6)))
    assert len(maximo) == 6 and max(maximo) == 1
    monkeypatch.setattr(seguridad, "TURN_SECONDS", 0.01)
    with seguridad._turno:
        assert client.post("/auth/login", json=datos).status_code == 503


def test_la_salud_no_se_limita(activo, monkeypatch):
    monkeypatch.setattr(limites, "GLOBAL", (2, 60))
    assert [activo.get("/health").status_code for _ in range(5)] == [200] * 5


def test_el_limitador_olvida_ips_antiguas(monkeypatch):
    reloj = [1000.0]
    monkeypatch.setattr(limites.time, "monotonic", lambda: reloj[0])
    limitador = limites.Limitador()
    for i in range(50):
        limitador.permitir((str(i), "*"), 5, 60)
    reloj[0] += 200
    limitador.permitir(("nueva", "*"), 5, 60)
    assert len(limitador._eventos) == 1


def test_cabeceras_de_seguridad():
    respuesta = TestClient(app).get("/health")
    assert respuesta.headers["x-content-type-options"] == "nosniff"
    assert respuesta.headers["x-frame-options"] == "DENY"
    assert "script-src 'self';" in respuesta.headers["content-security-policy"]


def test_rechaza_envios_enormes():
    r = TestClient(app).post("/auth/login", content=b"x" * 40000)
    assert r.status_code == 413


@pytest.mark.parametrize("origen", ["https://gervasio.sbs", "http://localhost:5173"])
def test_solo_la_salud_se_lee_desde_cualquier_origen(origen):
    client = TestClient(app)
    salud = client.get("/health", headers={"Origin": origen})
    assert salud.json() == {"status": "ok"}
    assert salud.headers["access-control-allow-origin"] == "*"
    assert "access-control-allow-credentials" not in salud.headers
    for ruta in ("/ready", "/cases", "/ranking", "/games", "/admin/summary"):
        r = client.get(ruta, headers={"Origin": origen})
        assert r.headers.get("access-control-allow-origin") != "*", ruta
        if origen == "https://gervasio.sbs":
            assert "access-control-allow-origin" not in r.headers, ruta
