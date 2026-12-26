import re

import pytest

from app.modelos import Game, SessionLocal

CLAVE = "clave-admin-solo-de-pruebas"
CASO = {
    "slug": "faro",
    "title": "El faro apagado",
    "victim": "Lucía Bravo",
    "scene": "el faro del hotel",
    "summary": "Lucía Bravo cuidaba el faro. Esa noche nadie vio la luz encendida.",
    "motive": "Bravo iba a contar quién usaba el muelle de noche",
    "object": "la bitácora del faro",
}


@pytest.fixture
def admin(client, monkeypatch):
    monkeypatch.setenv("ADMIN_CLAVE", CLAVE)
    r = client.post("/admin/session", json={"key": CLAVE})
    return {"Authorization": "Bearer " + r.json()["token"]}


@pytest.fixture
def observador(client):
    return {"Authorization": "Bearer " + client.post("/admin/demo").json()["token"]}


def abrir(client, h):
    return client.post("/games", json={}, headers=h).json()["id"]


def test_la_clave_se_comprueba(client, monkeypatch):
    monkeypatch.delenv("ADMIN_CLAVE", raising=False)
    assert client.post("/admin/session", json={"key": "x"}).status_code == 503
    monkeypatch.setenv("ADMIN_CLAVE", "corta")
    assert client.post("/admin/session", json={"key": "corta"}).status_code == 503
    monkeypatch.setenv("ADMIN_CLAVE", CLAVE)
    assert client.post("/admin/session", json={"key": "ñ"}).status_code == 401


def test_cambiar_la_clave_corta_las_sesiones(client, admin, monkeypatch):
    monkeypatch.setenv("ADMIN_CLAVE", CLAVE + "-nueva")
    assert client.get("/admin/users", headers=admin).status_code == 403


def test_un_expediente_en_blanco_no_se_guarda(client, admin, observador):
    blank = {**CASO, "slug": "vacio", "title": "     "}
    r = client.post("/admin/cases", json=blank, headers=admin)
    assert r.status_code == 422 and "título" in r.json()["detail"]
    listing = client.get("/admin/cases", headers=observador)
    assert listing.status_code == 200 and "vacio" not in listing.text


def test_retirar_la_clave_corta_las_sesiones(client, admin, monkeypatch):
    assert client.get("/admin/users", headers=admin).status_code == 200
    monkeypatch.delenv("ADMIN_CLAVE")
    assert client.get("/admin/users", headers=admin).status_code == 403


@pytest.mark.parametrize("path", ["summary", "games", "games/1", "cases", "users"])
def test_un_jugador_no_entra_al_panel(client, invitado, path):
    assert client.get(f"/admin/{path}").status_code == 401
    assert client.get(f"/admin/{path}", headers=invitado()).status_code == 403


def test_el_observador_no_puede_cambiar_nada(client, invitado, observador):
    game_id = abrir(client, invitado())
    for method, path, body in [
        ("DELETE", f"games/{game_id}", None),
        ("DELETE", "users/1", None),
        ("GET", "users", None),
        ("POST", "purge", {"days": 7}),
        ("POST", "cases", CASO),
        ("PUT", "cases/silencio", {**CASO, "slug": "silencio"}),
        ("PUT", "cases/silencio/active", {"active": False}),
    ]:
        r = client.request(method, f"/admin/{path}", json=body, headers=observador)
        assert r.status_code == 403, path
    with SessionLocal() as s:
        assert s.get(Game, game_id)


@pytest.mark.parametrize("nombre", ["observador", "Observador"])
def test_nadie_registra_el_usuario_de_demostracion(client, nombre):
    datos = {"username": nombre, "password": "Observador.Demo2026"}
    assert client.post("/auth/register", json=datos).status_code == 409


def test_ninguna_ruta_que_escribe_acepta_al_observador(client, observador):
    """Recorre el contrato: una ruta nueva sin protección también falla aquí."""
    revisadas = 0
    for path, methods in client.app.openapi()["paths"].items():
        if path.startswith("/auth/") or path in ("/admin/session", "/admin/demo"):
            continue
        for method in methods.keys() - {"get"}:
            url = re.sub(r"{\w+}", "1", path)
            r = client.request(method, url, headers=observador)
            assert r.status_code in (401, 403), (method, path)
            revisadas += 1
    assert revisadas >= 10


def test_el_observador_no_ve_soluciones_ni_nombres(client, invitado, observador, admin):
    r = client.post(
        "/auth/register",
        json={"username": "nombre_privado", "password": "clave-segura-1"},
    )
    game_id = abrir(client, {"Authorization": "Bearer " + r.json()["token"]})
    seen = client.get(f"/admin/games/{game_id}", headers=observador)
    assert seen.json()["culprit"] is None
    listing = client.get("/admin/games", headers=observador)
    assert "nombre_privado" not in seen.text + listing.text
    full = client.get(f"/admin/games/{game_id}", headers=admin).json()
    assert full["culprit"] and full["owner"] == "nombre_privado"


def test_estadisticas_y_filtros(client, invitado, observador):
    before = client.get("/admin/summary", headers=observador).json()
    abrir(client, invitado())
    after = client.get("/admin/summary", headers=observador).json()
    assert after["games"] == before["games"] + 1 and after["role"] == "observador"
    opened = client.get("/admin/games?status=abiertos", headers=observador).json()
    assert opened["total"] >= 1 and not any(g["finished"] for g in opened["items"])
    assert client.get("/admin/games?page=0", headers=observador).status_code == 422


def test_borrar_partidas_y_cuentas(client, invitado, admin):
    game_id = abrir(client, invitado())
    assert client.delete(f"/admin/games/{game_id}", headers=admin).status_code == 204
    assert client.delete(f"/admin/games/{game_id}", headers=admin).status_code == 404
    data = {"username": "se_va", "password": "clave-segura-1"}
    old = client.post("/auth/register", json=data).json()["token"]
    users = client.get("/admin/users", headers=admin).json()
    uid = next(u["id"] for u in users if u["username"] == "se_va")
    assert client.delete(f"/admin/users/{uid}", headers=admin).status_code == 204
    h = {"Authorization": "Bearer " + old}
    assert client.get("/games", headers=h).status_code == 401
    # Tampoco revive si otra persona registra el mismo nombre.
    assert client.post("/auth/register", json=data).status_code == 200
    assert client.get("/games", headers=h).status_code == 401


def test_limpiar_invitados_respeta_lo_reciente(client, invitado, admin):
    from datetime import timedelta

    h = invitado()
    recent, old = abrir(client, h), abrir(client, h)
    with SessionLocal() as s:
        s.get(Game, old).created_at -= timedelta(days=40)
        s.commit()
    r = client.post("/admin/purge", json={"days": 30}, headers=admin)
    assert r.json()["deleted"] == 1
    assert client.get(f"/games/{recent}", headers=h).status_code == 200
    assert client.get(f"/games/{old}", headers=h).status_code == 404


def test_gestionar_expedientes_no_altera_partidas_abiertas(client, invitado, admin):
    h = invitado()
    assert client.post("/admin/cases", json=CASO, headers=admin).status_code == 201
    assert client.post("/admin/cases", json=CASO, headers=admin).status_code == 409
    g = client.post("/games", json={"expediente": "faro"}, headers=h).json()
    edited = {**CASO, "title": "El faro encendido"}
    assert (
        client.put("/admin/cases/faro", json=edited, headers=admin).status_code == 200
    )
    same = client.get(f"/games/{g['id']}", headers=h).json()
    assert same["case"]["title"] == "El faro apagado"
    off = client.put("/admin/cases/faro/active", json={"active": False}, headers=admin)
    assert off.json()["active"] is False
    gone = client.post("/games", json={"expediente": "faro"}, headers=h)
    assert gone.status_code == 404
    assert "faro" not in client.get("/cases").text


def test_siempre_queda_un_expediente(client, admin):
    slugs = [c["slug"] for c in client.get("/cases").json()]
    codes = [
        client.put(
            f"/admin/cases/{s}/active", json={"active": False}, headers=admin
        ).status_code
        for s in slugs
    ]
    for s in slugs:
        client.put(f"/admin/cases/{s}/active", json={"active": True}, headers=admin)
    assert codes[-1] == 409 and set(codes[:-1]) == {200}
