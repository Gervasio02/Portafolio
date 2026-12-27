import json
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import sessionmaker

from app import main, modelos
from app.main import app
from app.modelos import Game, SessionLocal


def truth(game_id):
    with SessionLocal() as s:
        return s.get(Game, game_id).case_data


def ask(client, h, game_id, **body):
    r = client.post(
        f"/games/{game_id}/question",
        json={"suspect_id": 0, "message": "¿Dónde estaba?", **body},
        headers=h,
    )
    assert r.status_code == 200, r.text
    return [json.loads(x[6:]) for x in r.text.strip().split("\n\n")]


def cuenta(client, name, h=None):
    r = client.post(
        "/auth/register",
        json={"username": name, "password": "clave-segura-1"},
        headers=h or {},
    )
    assert r.status_code == 200, r.text
    return {"Authorization": "Bearer " + r.json()["token"]}, r.json()


def resolver(client, h, difficulty="facil", **extra):
    g = client.post(
        "/games", json={"difficulty": difficulty, **extra}, headers=h
    ).json()
    culprit = truth(g["id"])["culprit_id"]
    for clue_id in (0, 1, 2):
        ask(client, h, g["id"], suspect_id=culprit, clue_id=clue_id)
    r = client.post(f"/games/{g['id']}/accuse", json={"suspect_id": culprit}, headers=h)
    return g["id"], r.json()


def test_partida_completa_de_invitado(client, invitado):
    h = invitado()
    game_id, result = resolver(client, h)
    assert result["correct"] and result["score"] == 94
    assert result["breakdown"]["unchecked"] == 0
    # Al volver a abrir un caso cerrado se ve la misma resolución.
    again = client.get(f"/games/{game_id}", headers=h).json()
    assert again["finished"] and again["result"] == result
    assert client.get(f"/games/{game_id}").status_code == 401
    assert client.get(f"/games/{game_id}", headers=invitado()).status_code == 404
    late = client.post(f"/games/{game_id}/accuse", json={"suspect_id": 0}, headers=h)
    assert late.status_code == 400


def test_acusar_a_quien_no_fue_cierra_con_cero(client, invitado):
    h = invitado()
    g = client.post("/games", json={}, headers=h).json()
    for topic in ("coartada", "testigo", "mano"):
        ask(client, h, g["id"], topic=topic)
    innocent = (truth(g["id"])["culprit_id"] + 1) % 3
    r = client.post(
        f"/games/{g['id']}/accuse", json={"suspect_id": innocent}, headers=h
    ).json()
    assert not r["correct"] and r["score"] == 0 and r["breakdown"] is None
    assert r["accused"] != r["culprit"]


def test_no_se_puede_acusar_a_ciegas(client, invitado):
    h = invitado()
    g = client.post("/games", json={}, headers=h).json()
    ask(client, h, g["id"])
    r = client.post(f"/games/{g['id']}/accuse", json={"suspect_id": 0}, headers=h)
    assert r.status_code == 400 and "Te faltan 2" in r.json()["detail"]


def test_una_partida_abierta_no_filtra_nada(client, invitado):
    h = invitado()
    r = client.post("/games", json={"difficulty": "dificil"}, headers=h)
    g = r.json()
    case = truth(g["id"])
    everything = (
        r.text
        + client.get("/games", headers=h).text
        + client.get(f"/games/{g['id']}", headers=h).text
        + client.get("/cases").text
    )
    assert g["result"] is None
    for hidden in ("culprit", "case_data", '"seed"', '"found"', case["motive"]):
        assert hidden not in everything
    for s in case["suspects"]:
        assert s["secret"] not in everything
    # Presentar una prueba que todavía no se encuentra tampoco sirve.
    blocked = client.post(
        f"/games/{g['id']}/question",
        json={"suspect_id": 0, "message": "¿Y esto?", "clue_id": 2},
        headers=h,
    )
    assert blocked.status_code == 400


def test_un_testimonio_entrega_pruebas_nuevas(client, invitado):
    h = invitado()
    g = client.post("/games", json={"difficulty": "dificil"}, headers=h).json()
    news = []
    for s in g["case"]["suspects"]:
        news += ask(client, h, g["id"], suspect_id=s["id"], topic="testigo")[1][
            "new_clues"
        ]
    after = client.get(f"/games/{g['id']}", headers=h).json()
    assert sorted(news) == [1, 2, 3, 4]
    assert len(after["case"]["clues"]) == 5 and after["remaining"] == 20


def test_repetir_o_no_entender_no_gasta_preguntas(client, invitado):
    h = invitado()
    g = client.post("/games", json={}, headers=h).json()
    assert ask(client, h, g["id"])[0]["charged"]
    assert not ask(client, h, g["id"])[0]["charged"]
    assert not ask(client, h, g["id"], message="¿Le gusta el café?")[0]["charged"]
    after = client.get(f"/games/{g['id']}", headers=h).json()
    assert after["questions"] == 1 and len(after["history"]) == 1


def test_limite_de_preguntas_y_aun_se_puede_acusar(client, invitado):
    h = invitado()
    g = client.post("/games", json={}, headers=h).json()
    with SessionLocal() as s:
        s.get(Game, g["id"]).questions = 25
        s.commit()
    r = client.post(
        f"/games/{g['id']}/question",
        json={"suspect_id": 0, "message": "¿Dónde estaba?"},
        headers=h,
    )
    assert r.status_code == 400 and "acusar" in r.json()["detail"]
    r = client.post(f"/games/{g['id']}/accuse", json={"suspect_id": 0}, headers=h)
    assert r.status_code == 200


def test_preguntas_simultaneas_no_se_pisan(client, invitado):
    h = invitado()
    g = client.post("/games", json={}, headers=h).json()
    bodies = [
        {"suspect_id": s, "message": "…", "topic": t}
        for s in (0, 1, 2)
        for t in ("coartada", "mano")
    ]
    with ThreadPoolExecutor(6) as pool:
        codes = list(
            pool.map(
                lambda b: client.post(
                    f"/games/{g['id']}/question", json=b, headers=h
                ).status_code,
                bodies,
            )
        )
    after = client.get(f"/games/{g['id']}", headers=h).json()
    assert set(codes) <= {200, 409}
    assert codes.count(200) == after["questions"] == len(after["history"])


def test_notas_y_descartes_se_guardan(client, invitado):
    h = invitado()
    g = client.post("/games", json={}, headers=h).json()
    url = f"/games/{g['id']}/notes"
    client.put(url, json={"notes": "Miente", "discarded": [2, 1, 1]}, headers=h)
    # Un cliente antiguo que solo envía notas no borra los descartes.
    client.put(url, json={"notes": "Miente seguro"}, headers=h)
    after = client.get(f"/games/{g['id']}", headers=h).json()
    assert after["notes"] == "Miente seguro" and after["discarded"] == [1, 2]


def test_el_codigo_repite_el_caso_sin_entrar_al_ranking(client):
    ana, _ = cuenta(client, "codigo_ana")
    leo, _ = cuenta(client, "codigo_leo")
    first, result = resolver(client, ana)
    second, _ = resolver(client, leo, code=result["code"])
    assert truth(first) == truth(second)
    players = [r["player"] for r in client.get("/ranking").json()]
    assert "codigo_ana" in players and "codigo_leo" not in players
    bad = client.post("/games", json={"code": "nada-facil-1"}, headers=ana)
    assert bad.status_code == 404


def test_ranking_muestra_lo_mejor_de_cada_cuenta(client):
    h, _ = cuenta(client, "ranking_eva")
    resolver(client, h)
    resolver(client, h)
    assert [r["player"] for r in client.get("/ranking?difficulty=facil").json()].count(
        "ranking_eva"
    ) == 1
    assert "ranking_eva" not in client.get("/ranking?difficulty=dificil").text
    assert client.get("/ranking?difficulty=x").status_code == 422


def test_una_cuenta_no_puede_vaciar_el_ranking(client):
    cuenta(client, "acapara")
    otra, _ = cuenta(client, "modesta")
    resolver(client, otra)
    with SessionLocal() as s:
        for _ in range(60):
            s.add(
                Game(
                    owner="user:acapara",
                    seed=1,
                    difficulty="facil",
                    questions=3,
                    finished=True,
                    score=99,
                    ranked=True,
                    notes="",
                    history=[],
                    presented=[],
                )
            )
        s.commit()
    rows = [r["player"] for r in client.get("/ranking?difficulty=facil").json()]
    assert rows.count("acapara") == 1 and "modesta" in rows


def test_crear_cuenta_conserva_los_casos_de_invitado(client, invitado):
    h = invitado()
    g = client.post("/games", json={}, headers=h).json()
    mine, data = cuenta(client, "adopta_1", h)
    assert data["adopted"] == 1
    assert client.get(f"/games/{g['id']}", headers=mine).status_code == 200
    assert client.get(f"/games/{g['id']}", headers=h).status_code == 404
    # El token de otra cuenta no sirve para llevarse sus casos.
    _, other = cuenta(client, "adopta_2", mine)
    assert other["adopted"] == 0


def test_cuentas(client):
    cuenta(client, "Marta")
    body = {"username": "MARTA", "password": "clave-segura-1"}
    assert client.post("/auth/register", json=body).status_code == 409
    assert client.post("/auth/login", json=body).json()["username"] == "Marta"
    wrong = client.post("/auth/login", json={**body, "password": "otra-clave-1"})
    ghost = client.post("/auth/login", json={**body, "username": "nadie_aqui"})
    assert wrong.status_code == ghost.status_code == 401
    assert wrong.json() == ghost.json()


@pytest.mark.parametrize(
    "method,url,body,expected",
    [
        ("post", "/auth/register", {"username": "a b", "password": "x"}, "usuario"),
        ("post", "/games", {"seed": -1}, "número del caso"),
        ("post", "/games", {"difficulty": "imposible"}, "dificultad"),
        ("post", "/games", {"code": "../../x"}, "código"),
        ("post", "/games/1/question", {"suspect_id": 0, "message": "  "}, "pregunta"),
        ("get", "/games/99999999999999999999", None, "número de caso"),
    ],
)
def test_los_errores_dicen_que_corregir(client, invitado, method, url, body, expected):
    r = client.request(method, url, json=body, headers=invitado())
    assert r.status_code == 422 and expected in r.json()["detail"]


def test_tope_de_casos_abiertos(client, invitado, monkeypatch):
    monkeypatch.setattr(main, "MAX_OPEN_GAMES", 2)
    h = invitado()
    codes = [client.post("/games", json={}, headers=h).status_code for _ in range(3)]
    assert codes == [200, 200, 409]


def test_el_caso_de_practica_no_suma_al_ranking_ni_muestra_la_solucion(
    client, invitado
):
    """La guía lo abre con dificultad fácil y un número elegido por la interfaz."""
    r = client.post(
        "/games", json={"difficulty": "facil", "seed": 12345}, headers=invitado()
    )
    game = r.json()
    assert game["ranked"] is False and game["result"] is None
    assert len(game["case"]["clues"]) == game["case"]["physical_total"] == 3
    assert "culprit" not in r.text and "motive" not in r.text


def test_sesiones_invalidas(client):
    from app.seguridad import token

    for subject in ("staff:admin", "staff:observador", "otro", "user:fantasma"):
        h = {"Authorization": "Bearer " + token(subject, 1)}
        assert client.get("/games", headers=h).status_code == 401
    old = {"Authorization": "Bearer " + token("guest:x", -1)}
    assert "venció" in client.get("/games", headers=old).json()["detail"]


def test_migra_una_base_de_la_primera_version(tmp_path, client, invitado):
    url = f"sqlite:///{(tmp_path / 'vieja.db').as_posix()}"
    old = create_engine(url)
    with old.begin() as c:
        c.execute(
            text(
                "CREATE TABLE games (id INTEGER PRIMARY KEY, owner VARCHAR(80) NOT NULL,"
                " seed INTEGER NOT NULL, difficulty VARCHAR(10) NOT NULL, questions INTEGER"
                " NOT NULL, finished BOOLEAN NOT NULL, score INTEGER, notes VARCHAR(4000)"
                " NOT NULL, history JSON NOT NULL, presented JSON NOT NULL)"
            )
        )
        c.execute(
            text(
                "INSERT INTO games VALUES (1,'guest:a',42,'facil',2,0,NULL,'nota','[]','[]')"
            )
        )
    modelos.migrar(old)
    modelos.migrar(old)  # se puede repetir en cada arranque
    with sessionmaker(old)() as s:
        g = s.scalars(select(Game)).one()
        assert g.notes == "nota" and g.case_data is None
    old.dispose()


def test_una_partida_antigua_se_puede_terminar(client, invitado):
    h = invitado()
    g = client.post("/games", json={}, headers=h).json()
    with SessionLocal() as s:
        row = s.get(Game, g["id"])
        row.case_data = row.found = row.ranked = None
        row.seed = 42
        s.commit()
    state = client.get(f"/games/{g['id']}", headers=h).json()
    assert state["case"]["version"] == 1 and len(state["case"]["clues"]) == 3
    ask(client, h, g["id"], clue_id=0)
    culprit = main.engine_v1.generate_case(42, "facil").culprit_id
    r = client.post(
        f"/games/{g['id']}/accuse", json={"suspect_id": culprit}, headers=h
    ).json()
    assert r["correct"] and r["score"] == 98
    assert client.get("/games", headers=h).json()[0]["title"]
    assert client.get(f"/games/{g['id']}", headers=h).json()["result"]["correct"]


def test_readiness_checks_database(monkeypatch):
    client = TestClient(app)
    assert client.get("/ready").status_code == 200

    def unavailable():
        raise OperationalError("SELECT 1", {}, Exception("unavailable"))

    monkeypatch.setattr(main.engine, "connect", unavailable)
    response = client.get("/ready")
    assert response.status_code == 503
    assert "unavailable" not in response.text


def test_production_requires_strong_configured_secret(monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    for secret in (
        "",
        "solo-desarrollo-cambiar-antes-de-desplegar",
        "cambia-esta-clave-por-una-larga-y-aleatoria",
        "short",
    ):
        monkeypatch.setenv("JWT_SECRET", secret)
        with pytest.raises(RuntimeError):
            main.signing_secret()
    monkeypatch.setenv("JWT_SECRET", "x" * 32)
    assert main.signing_secret() == "x" * 32


def test_development_secret_is_not_predictable(monkeypatch):
    monkeypatch.setenv("APP_ENV", "development")
    monkeypatch.delenv("JWT_SECRET", raising=False)
    with pytest.warns(RuntimeWarning):
        first = main.signing_secret()
    with pytest.warns(RuntimeWarning):
        second = main.signing_secret()
    assert first != second
