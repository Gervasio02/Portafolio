from datetime import timedelta

from app import modelos
from app.modelos import Game, SessionLocal, engine, now


def test_acepta_los_formatos_de_url_de_postgresql():
    esperada = "postgresql+psycopg://u:c@servidor:5432/base?sslmode=require"
    for prefijo in ("postgres://", "postgresql://", "postgresql+psycopg://"):
        url = prefijo + "u:c@servidor:5432/base?sslmode=require"
        assert modelos.url_de_base(url) == esperada
    assert modelos.url_de_base("sqlite:///./x.db") == "sqlite:///./x.db"


def test_borra_solo_los_casos_vencidos_de_invitados():
    viejo, nuevo = now() - timedelta(days=31), now()
    casos = {
        "guest:vencido": viejo,
        "guest:vigente": nuevo,
        "user:antigua": viejo,
    }
    with SessionLocal() as sesion:
        for dueno, fecha in casos.items():
            sesion.add(Game(owner=dueno, seed=1, difficulty="facil", created_at=fecha))
        sesion.commit()
    modelos.borrar_invitados_vencidos(engine)
    with SessionLocal() as sesion:
        quedan = {g.owner for g in sesion.query(Game).filter(Game.owner.in_(casos))}
        assert quedan == {"guest:vigente", "user:antigua"}
        sesion.query(Game).filter(Game.owner.in_(casos)).delete()
        sesion.commit()


def test_las_notas_aceptan_el_caracter_nulo(client, invitado):
    auth = invitado()
    caso = client.post("/games", json={"difficulty": "facil"}, headers=auth).json()
    respuesta = client.put(
        f"/games/{caso['id']}/notes", json={"notes": "a\x00b"}, headers=auth
    )
    assert respuesta.status_code == 200
    assert respuesta.json()["notes"] == "ab"
