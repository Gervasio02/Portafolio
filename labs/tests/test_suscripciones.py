"""Suscripciones de las apps de Windows: prueba, permisos firmados y administración."""

import base64
import hashlib
import importlib.util
import json
import os
import sqlite3
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature
from fastapi.testclient import TestClient

from app import suscripciones
from app.main import create_app
from app.suscripciones import fecha, iso, sumar

CLAVE = "clave-de-prueba-de-sereno-con-largo-suficiente"
ADMIN = {"Authorization": f"Bearer {CLAVE}"}
LLAVE = ec.generate_private_key(ec.SECP256R1())
PRIVADA = base64.b64encode(
    LLAVE.private_bytes(serialization.Encoding.DER, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
).decode()
EQUIPO = "a" * 64
PUBLICA = LLAVE.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
NOMBRE = hashlib.sha256(PUBLICA).hexdigest()[:8]


@pytest.fixture(params=["sqlite", "postgres"])
def entorno(request, tmp_path, monkeypatch):
    if request.param == "postgres":
        url = os.getenv("LABS_PRUEBAS_POSTGRES")
        if not url:
            pytest.skip("Falta LABS_PRUEBAS_POSTGRES")
        import psycopg

        with psycopg.connect(url) as c:
            c.execute("DROP TABLE IF EXISTS analitica.suscripciones, analitica.suscripciones_movimientos")
        monkeypatch.setenv("ANALITICA_DB_URL", url)
    else:
        monkeypatch.delenv("ANALITICA_DB_URL", raising=False)
    monkeypatch.setenv("SUSCRIPCIONES_FIRMA", PRIVADA)
    monkeypatch.setenv("SUSCRIPCIONES_CLAVE", CLAVE)
    monkeypatch.delenv("APP_ENV", raising=False)
    monkeypatch.setenv("RATE_LIMIT", "off")
    return tmp_path


@pytest.fixture
def client(entorno):
    return TestClient(create_app(str(entorno / "s.db"), targets={"demo": "http://x"}))


@pytest.fixture
def reloj(monkeypatch):
    """Adelanta la hora del servidor sin esperar."""

    class Reloj(datetime):
        corrido = timedelta()

        @classmethod
        def now(cls, tz=None):
            return datetime.now(tz) + cls.corrido

    monkeypatch.setattr(suscripciones, "datetime", Reloj)
    return Reloj


def abrir(permiso: str) -> dict:
    """Lo mismo que hace la app: comprueba la firma antes de leer."""
    parte, firma = permiso.split(".")
    crudo = base64.urlsafe_b64decode(firma + "==")
    assert len(crudo) == 64
    der = encode_dss_signature(int.from_bytes(crudo[:32], "big"), int.from_bytes(crudo[32:], "big"))
    LLAVE.public_key().verify(der, parte.encode(), ec.ECDSA(hashes.SHA256()))
    return json.loads(base64.urlsafe_b64decode(parte + "=" * (-len(parte) % 4)))


def pedir(client, equipo=EQUIPO, **cambios):
    datos = {"app": "caja", "equipo": equipo, "version": "1.2.0", "terminos": "2026-12", **cambios}
    return client.post("/api/suscripciones/revisar", json=datos)


def ordenar(client, accion, ident=None, **datos):
    if ident is None:
        ficha = fichas(client)[0]
        ident, datos = ficha["id"], {"revision": ficha["revision"], **datos}
    return client.post(f"/api/suscripciones/admin/{ident}/{accion}", json=datos, headers=ADMIN)


def fichas(client):
    return client.get("/api/suscripciones/admin", headers=ADMIN).json()["equipos"]


def dias(permiso, desde="emitido"):
    return (fecha(permiso["vence"]) - fecha(permiso[desde])).total_seconds() / 86400


def test_la_prueba_dura_siete_dias_y_no_se_reinicia(client, reloj):
    r = pedir(client)
    assert r.status_code == 200
    primero = abrir(r.json()["permiso"])
    assert (primero["tipo"], primero["estado"], primero["clave"], primero["equipo"]) == ("prueba", "activa", NOMBRE, EQUIPO)
    assert dias(primero) == 7 and primero["revisar"] == primero["vence"]
    reloj.corrido = timedelta(days=20)
    otra = abrir(pedir(client).json()["permiso"])
    assert (otra["vence"], otra["codigo"]) == (primero["vence"], primero["codigo"])
    assert fichas(client)[0]["estado"] == "vencida"
    assert len(fichas(client)) == 1


def test_un_equipo_nuevo_tiene_que_aceptar_los_terminos(client):
    assert pedir(client, terminos=None).status_code == 409
    assert fichas(client) == []
    pedir(client)
    assert pedir(client, terminos=None).status_code == 200


@pytest.mark.parametrize(
    "cambios",
    [{"app": "otra"}, {"app": ["caja"]}, {"equipo": "A" * 64}, {"equipo": "a" * 63}, {"equipo": "a" * 64 + "\n"},
     {"version": "<b>1</b>"}, {"version": 1}, {"terminos": "ya"}],
)  # fmt: skip
def test_datos_invalidos(client, cambios):
    assert pedir(client, **cambios).status_code in (409, 422)
    assert fichas(client) == []


def test_un_permiso_alterado_no_pasa_la_firma(client):
    parte, firma = pedir(client).json()["permiso"].split(".")
    datos = json.loads(base64.urlsafe_b64decode(parte + "=" * (-len(parte) % 4)))
    datos["vence"] = None
    falsa = base64.urlsafe_b64encode(json.dumps(datos).encode()).rstrip(b"=").decode()
    with pytest.raises(InvalidSignature):
        abrir(f"{falsa}.{firma}")


@pytest.mark.parametrize("plan,minimo,maximo", [("semana", 7, 7), ("mes", 28, 31), ("ano", 365, 366)])
def test_activar_cuenta_desde_hoy_y_luego_suma(client, plan, minimo, maximo):
    pedir(client)
    r = ordenar(client, "activar", plan=plan, cliente="Almacén Ejemplo")
    assert r.status_code == 200 and r.json()["equipo"]["cliente"] == "Almacén Ejemplo"
    uno = abrir(pedir(client).json()["permiso"])
    assert uno["tipo"] == "suscripcion" and minimo - 0.1 <= dias(uno) <= maximo + 0.1
    ordenar(client, "activar", plan=plan)
    dos = abrir(pedir(client).json()["permiso"])
    assert 2 * minimo - 0.1 <= dias(dos) <= 2 * maximo + 0.1
    assert dos["cliente"] == "Almacén Ejemplo"
    assert dos["inicio"] == uno["inicio"]


def test_duracion_escrita_a_mano(client):
    pedir(client)
    for cantidad, unidad in [(0, "dias"), (3651, "dias"), (121, "meses"), (True, "dias"), ("5", "dias"), (1.5, "dias"), (5, "horas"), (5, ["dias"])]:
        assert ordenar(client, "activar", plan="personalizada", cantidad=cantidad, unidad=unidad).status_code == 422
    assert ordenar(client, "activar", plan="siempre").status_code == 422
    assert fichas(client)[0]["tipo"] == "prueba"
    ordenar(client, "activar", plan="personalizada", cantidad=45, unidad="dias")
    assert 44.9 <= dias(abrir(pedir(client).json()["permiso"])) <= 45.1


def test_reemplazar_corrige_un_plazo(client):
    pedir(client)
    ordenar(client, "activar", plan="ano")
    ordenar(client, "activar", plan="semana", reemplazar=True)
    assert 6.9 <= dias(abrir(pedir(client).json()["permiso"])) <= 7.1


@pytest.mark.parametrize("plan", ["mes", "indefinida"])
def test_una_orden_repetida_no_cambia_nada(client, plan):
    pedir(client)
    vista = fichas(client)[0]["revision"]
    assert ordenar(client, "activar", plan=plan, revision=vista).status_code == 200
    ordenar(client, "suspender")
    antes = fichas(client)[0]
    for revision in (vista, None, str(antes["revision"]), True):
        assert ordenar(client, "activar", plan=plan, revision=revision).status_code == 409
    assert fichas(client)[0] == antes and antes["estado"] == "suspendida"


def test_indefinida_pide_conexion_cada_treinta_dias(client):
    pedir(client)
    ordenar(client, "activar", plan="indefinida")
    p = abrir(pedir(client).json()["permiso"])
    assert p["vence"] is None
    assert (fecha(p["revisar"]) - fecha(p["emitido"])).days == 30
    manual = ordenar(client, "codigo").json()
    assert manual["vence"] is None and abrir(manual["permiso"])["revisar"] is None


def test_suspender_y_reanudar_no_mueven_la_fecha(client):
    pedir(client)
    vence = ordenar(client, "activar", plan="mes").json()["equipo"]["vence"]
    assert ordenar(client, "suspender").json()["equipo"]["estado"] == "suspendida"
    assert abrir(pedir(client).json()["permiso"])["estado"] == "suspendida"
    assert ordenar(client, "codigo").status_code == 409
    assert ordenar(client, "reanudar").json()["equipo"]["vence"] == vence
    assert abrir(pedir(client).json()["permiso"])["estado"] == "activa"


def test_codigo_manual_sirve_hasta_el_vencimiento(client):
    pedir(client)
    assert ordenar(client, "codigo").status_code == 409  # sigue en prueba
    ordenar(client, "activar", plan="ano")
    assert fichas(client)[0]["codigo_manual"] is None
    r = ordenar(client, "codigo").json()
    assert r["equipo"] == {k: v for k, v in fichas(client)[0].items() if k != "misma_red"} and r["equipo"]["codigo_manual"]
    p = abrir(r["permiso"])
    assert p["revisar"] == p["vence"] and p["equipo"] == EQUIPO


def test_sin_clave_no_se_ve_ni_se_cambia_nada(client):
    pedir(client)
    assert client.get("/api/suscripciones/admin").status_code == 401
    assert client.post("/api/suscripciones/admin/1/activar", json={"plan": "ano"}).status_code == 401
    for _ in range(4):
        client.get("/api/suscripciones/admin", headers={"Authorization": "Bearer otra"})
    assert client.get("/api/suscripciones/admin", headers={"Authorization": "Bearer otra"}).status_code == 429


def test_la_administracion_no_entrega_el_identificador_del_equipo(client):
    pedir(client)
    r = client.get("/api/suscripciones/admin", headers=ADMIN)
    assert EQUIPO not in r.text and r.headers["cache-control"] == "no-store"
    assert set(fichas(client)[0]) == {
        "id", "app", "codigo", "tipo", "estado", "plan", "cliente", "contacto", "nota",
        "inicio", "vence", "visto", "version", "terminos", "creado", "revision", "misma_red", "codigo_manual",
    }  # fmt: skip
    assert ordenar(client, "borrar").status_code == 404
    assert ordenar(client, "activar", ident=999, plan="mes").status_code == 404


def test_movimientos(client):
    pedir(client)
    ordenar(client, "activar", plan="mes")
    ordenar(client, "datos", cliente="Ferretería Ejemplo", contacto="ana@ejemplo.cl", nota="")
    movimientos = client.get("/api/suscripciones/admin", headers=ADMIN).json()["movimientos"]
    assert [m["accion"] for m in movimientos] == ["datos", "activar"]
    assert "ana@ejemplo.cl" not in json.dumps(movimientos)


def test_los_topes_de_altas_sobreviven_a_un_reinicio(entorno, monkeypatch):
    def nuevo():
        return TestClient(create_app(str(entorno / "l.db"), targets={"demo": "http://x"}))

    client = nuevo()
    assert [pedir(client, equipo=f"{i:064x}").status_code for i in range(11)] == [200] * 10 + [429]
    client = nuevo()
    assert pedir(client, equipo="b" * 64).status_code == 429
    assert pedir(client, equipo=f"{0:064x}").status_code == 200  # el que ya existía sigue
    assert fichas(client)[0]["misma_red"] == 10
    otra = {"X-Forwarded-For": "200.1.2.3"}
    datos = {"app": "caja", "equipo": "b" * 64, "version": "1.2.0", "terminos": "2026-12"}
    assert client.post("/api/suscripciones/revisar", json=datos, headers=otra).status_code == 200
    monkeypatch.setattr(suscripciones, "MAX_NUEVOS_DIA", 11)
    datos["equipo"] = "c" * 64
    assert client.post("/api/suscripciones/revisar", json=datos, headers={"X-Forwarded-For": "200.9.9.9"}).status_code == 429
    # El tope es de cada app: Cuadra sigue aceptando pruebas.
    assert client.post("/api/suscripciones/revisar", json={**datos, "app": "cuadra"}, headers={"X-Forwarded-For": "200.9.9.9"}).status_code == 200
    # Gervasio igual puede registrar a su cliente y entregarle un código.
    r = client.post("/api/suscripciones/admin/registrar", json={"app": "caja", "equipo": "c" * 64}, headers=ADMIN)
    ficha = r.json()["equipo"]
    assert ordenar(client, "activar", ident=ficha["id"], revision=ficha["revision"], plan="mes").status_code == 200
    assert ordenar(client, "codigo", ident=ficha["id"], revision=ficha["revision"]).status_code == 409
    assert abrir(ordenar(client, "codigo", ident=ficha["id"], revision=ficha["revision"] + 1).json()["permiso"])["equipo"] == "c" * 64


def test_registrar_a_mano_exige_clave_y_no_duplica(client):
    ruta, datos = "/api/suscripciones/admin/registrar", {"app": "caja", "equipo": EQUIPO}
    assert client.post(ruta, json=datos).status_code == 401
    assert client.post(ruta, json={**datos, "equipo": "x"}, headers=ADMIN).status_code == 422
    pedir(client)
    assert client.post(ruta, json=datos, headers=ADMIN).json()["equipo"]["id"] == fichas(client)[0]["id"]
    assert len(fichas(client)) == 1


def test_las_pruebas_no_tapan_a_los_clientes(client, monkeypatch):
    pedir(client)
    ordenar(client, "activar", plan="ano", cliente="Botillería 100%")
    for i in range(5):
        pedir(client, equipo=f"{i:064x}")
    monkeypatch.setattr(suscripciones, "MAX_FICHAS", 3)
    lista = fichas(client)
    assert len(lista) == 3 and lista[0]["cliente"] == "Botillería 100%"

    def buscar(texto):
        r = client.get("/api/suscripciones/admin", params={"buscar": texto}, headers=ADMIN)
        return [f["codigo"] for f in r.json()["equipos"]]

    assert buscar(lista[0]["codigo"].lower()) == buscar("100%") == [lista[0]["codigo"]]
    assert buscar("%") == [lista[0]["codigo"]] and buscar("_") == [] and buscar("' OR 1=1 --") == []


def test_ordenes_y_altas_simultaneas(client):
    with ThreadPoolExecutor(6) as hilos:
        codigos = {r.json()["codigo"] for r in hilos.map(lambda _: pedir(client), range(6))}
        assert len(codigos) == 1 and len(fichas(client)) == 1
        ficha = fichas(client)[0]
        r = list(hilos.map(lambda _: ordenar(client, "activar", ident=ficha["id"], revision=ficha["revision"], plan="mes"), range(6)))
    assert sorted(x.status_code for x in r) == [200] + [409] * 5
    assert dias(abrir(pedir(client).json()["permiso"])) < 32


def test_una_rafaga_no_pasa_el_tope(client):
    with ThreadPoolExecutor(20) as hilos:
        codigos = list(hilos.map(lambda i: pedir(client, equipo=f"{i:064x}").status_code, range(20)))
    assert sorted(codigos) == [200] * 10 + [429] * 10


def test_el_registro_a_mano_queda_anotado(client):
    client.post("/api/suscripciones/admin/registrar", json={"app": "caja", "equipo": EQUIPO}, headers=ADMIN)
    datos = client.get("/api/suscripciones/admin", headers=ADMIN).json()
    assert [m["accion"] for m in datos["movimientos"]] == ["registrar"] and datos["equipos"][0]["terminos"] == ""
    pedir(client)
    pedir(client, terminos="2027-01")
    assert fichas(client)[0]["terminos"] == "2026-12"


def test_sin_configurar_responde_503_y_lo_demas_sigue(entorno, monkeypatch):
    for variable, valor in [("SUSCRIPCIONES_FIRMA", ""), ("SUSCRIPCIONES_FIRMA", "no-es-una-clave")]:
        monkeypatch.setenv(variable, valor)
        client = TestClient(create_app(str(entorno / "c.db"), targets={"demo": "http://x"}))
        assert pedir(client).status_code == 503
        assert client.get("/health").status_code == 200
    monkeypatch.setenv("SUSCRIPCIONES_CLAVE", "corta")
    assert client.get("/api/suscripciones/admin", headers={"Authorization": "Bearer corta"}).status_code == 503


def test_en_produccion_no_acepta_sqlite(tmp_path, monkeypatch):
    """Con SQLite cada reinicio de la app regalaría otra semana."""
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("LABS_GUEST_MODE", "on")
    monkeypatch.setenv("SUSCRIPCIONES_FIRMA", PRIVADA)
    monkeypatch.setenv("SUSCRIPCIONES_CLAVE", CLAVE)
    monkeypatch.delenv("ANALITICA_DB_URL", raising=False)
    client = TestClient(create_app(str(tmp_path / "p.db"), targets={"demo": "http://x"}))
    assert pedir(client).status_code == 503
    assert client.get("/api/suscripciones/admin", headers=ADMIN).status_code == 503


def test_si_postgres_vuelve_las_suscripciones_tambien(tmp_path, monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("LABS_GUEST_MODE", "on")
    monkeypatch.setenv("SUSCRIPCIONES_FIRMA", PRIVADA)
    monkeypatch.delenv("ANALITICA_DB_URL", raising=False)
    client = TestClient(create_app(str(tmp_path / "v.db"), targets={"demo": "http://x"}))
    creados = []

    class Recuperado(suscripciones.Almacen):
        def __init__(self, ruta):
            super().__init__(ruta)
            creados.append(ruta)
            self.postgres = True  # hace de PostgreSQL ya disponible
            self._sql = lambda consulta: consulta

    monkeypatch.setattr(suscripciones, "Almacen", Recuperado)
    monkeypatch.setattr(Recuperado, "_conexion", lambda self: _como_sqlite(self))
    assert pedir(client).status_code == 503 and creados == []  # todavía no pasa un minuto
    monkeypatch.setattr(suscripciones, "REINTENTO_BASE", 0)
    assert pedir(client).status_code == 200
    assert pedir(client).status_code == 200 and len(creados) == 1


def test_reintentar_la_base_no_congela_ni_muestra_errores(tmp_path, monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("LABS_GUEST_MODE", "on")
    monkeypatch.setenv("SUSCRIPCIONES_FIRMA", PRIVADA)
    monkeypatch.delenv("ANALITICA_DB_URL", raising=False)
    client = TestClient(create_app(str(tmp_path / "r.db"), targets={"demo": "http://x"}))
    entro, soltar, intentos = threading.Event(), threading.Event(), []

    def lento(_):
        intentos.append(1)
        entro.set()
        soltar.wait(20)
        raise sqlite3.OperationalError("database is locked")

    monkeypatch.setattr(suscripciones, "Almacen", lento)
    monkeypatch.setattr(suscripciones, "REINTENTO_BASE", 0)
    with ThreadPoolExecutor(1) as hilo:
        primera = hilo.submit(pedir, client)
        assert entro.wait(10)
        # Mientras una prueba la conexión, las demás reciben respuesta al tiro.
        assert [pedir(client).status_code for _ in range(5)] == [503] * 5 and len(intentos) == 1
        soltar.set()
        assert primera.result().status_code == 503
    monkeypatch.setattr(suscripciones, "REINTENTO_BASE", 60)
    assert pedir(client).status_code == 503 and len(intentos) == 1


@contextmanager
def _como_sqlite(almacen):
    class Traductor:
        def __init__(self, c):
            self.c = c

        def execute(self, consulta, valores=()):
            if "pg_advisory_xact_lock" in consulta:
                consulta = "BEGIN IMMEDIATE"
            if consulta.startswith("SET LOCAL"):
                return None
            return self.c.execute(consulta.replace("BIGSERIAL PRIMARY KEY", "INTEGER PRIMARY KEY"), valores)

    conexion = sqlite3.connect(almacen.sqlite_path)
    try:
        with conexion:
            yield Traductor(conexion)
    finally:
        conexion.close()


def test_si_la_base_se_corta_no_se_ve_el_error(client, monkeypatch):
    def cortada(*_):
        raise RuntimeError("clave-secreta-del-servidor")

    monkeypatch.setattr(suscripciones.Suscripciones, "ver", cortada)
    r = pedir(client)
    assert r.status_code == 503 and "secreta" not in r.text


@pytest.mark.parametrize(
    "desde,cantidad,unidad,hasta",
    [
        ("2027-01-31T15:00:00Z", 1, "meses", "2027-02-28T15:00:00Z"),
        ("2026-12-24T15:00:00Z", 1, "meses", "2027-01-24T15:00:00Z"),
        ("2026-12-24T15:00:00Z", 12, "meses", "2027-12-24T15:00:00Z"),
        ("2028-02-29T15:00:00Z", 12, "meses", "2029-02-28T15:00:00Z"),
        # Entre medio Chile atrasa el reloj: vence a la misma hora local.
        ("2027-04-01T15:00:00Z", 7, "dias", "2027-04-08T16:00:00Z"),
    ],
)
def test_sumar_plazos(desde, cantidad, unidad, hasta):
    assert iso(sumar(fecha(desde), cantidad, unidad)) == hasta


def test_las_claves_se_crean_una_sola_vez(tmp_path, capsys):
    ruta = Path(__file__).parents[1] / "scripts/claves_suscripciones.py"
    espec = importlib.util.spec_from_file_location("claves", ruta)
    claves = importlib.util.module_from_spec(espec)
    espec.loader.exec_module(claves)
    claves.crear(tmp_path / "s")
    privada = (tmp_path / "s/firma-privada.txt").read_text()
    firma = suscripciones.Firma(privada)
    assert abrir_con(firma, tmp_path / "s/firma-publica.txt")
    with pytest.raises(FileExistsError):
        claves.crear(tmp_path / "s")
    assert (tmp_path / "s/firma-privada.txt").read_text() == privada
    assert len((tmp_path / "s/clave-sereno.txt").read_text()) >= 32
    assert privada not in capsys.readouterr().out


def abrir_con(firma, publica: Path) -> bool:
    llave = serialization.load_der_public_key(base64.b64decode(publica.read_text()))
    parte, crudo = firma.permiso({"hora": iso(datetime.now(timezone.utc))}).split(".")
    f = base64.urlsafe_b64decode(crudo + "==")
    llave.verify(encode_dss_signature(int.from_bytes(f[:32], "big"), int.from_bytes(f[32:], "big")), parte.encode(), ec.ECDSA(hashes.SHA256()))
    return True


@pytest.mark.parametrize("app,prefijo", [("caja", "CAJA-"), ("cuadra", "CUADRA-")])
def test_el_ciclo_completo_con_el_reloj(client, reloj, app, prefijo):
    """Prueba, vencimiento, pago, vencimiento del pago y vuelta del cliente."""

    def ver():
        r = pedir(client, app=app)
        assert r.status_code == 200 and r.json()["codigo"].startswith(prefijo)
        return abrir(r.json()["permiso"])

    prueba = ver()
    assert prueba["app"] == app and prueba["tipo"] == "prueba" and dias(prueba, "inicio") == 7
    reloj.corrido = timedelta(days=7) - timedelta(minutes=5)
    assert fichas(client)[0]["estado"] == "activa"
    reloj.corrido = timedelta(days=7, seconds=5)
    assert ver()["vence"] == prueba["vence"] and fichas(client)[0]["estado"] == "vencida"
    ordenar(client, "activar", plan="mes")
    pagada = ver()
    assert pagada["tipo"] == "suscripcion" and 28 <= round(dias(pagada)) <= 31
    assert fichas(client)[0]["estado"] == "activa"
    reloj.corrido += timedelta(days=32)
    assert ver()["vence"] == pagada["vence"] and fichas(client)[0]["estado"] == "vencida"
    # Quien vuelve tarde paga desde hoy, no por los días que no la usó.
    ordenar(client, "activar", plan="semana")
    assert 6.99 < dias(ver()) <= 7 and fichas(client)[0]["estado"] == "activa"


def test_cada_app_lleva_su_propia_prueba(client):
    """Pagar una no abre la otra, aunque llegara el mismo resumen de equipo."""
    assert pedir(client).status_code == pedir(client, app="cuadra").status_code == 200
    caja = next(f for f in fichas(client) if f["app"] == "caja")
    ordenar(client, "activar", caja["id"], revision=caja["revision"], plan="ano")
    assert abrir(pedir(client).json()["permiso"])["tipo"] == "suscripcion"
    otra = abrir(pedir(client, app="cuadra").json()["permiso"])
    assert otra["tipo"] == "prueba" and otra["app"] == "cuadra"


def test_la_clave_correcta_entra_aunque_otro_se_equivoque(client, monkeypatch):
    mala = {"Authorization": "Bearer nada"}
    respuestas = [client.get("/api/suscripciones/admin", headers=mala).status_code for _ in range(7)]
    assert respuestas == [401] * 5 + [429] * 2
    assert client.get("/api/suscripciones/admin", headers=ADMIN).status_code == 200
    # Un salto de línea al pegar el secreto no deja fuera a nadie.
    monkeypatch.setenv("SUSCRIPCIONES_CLAVE", CLAVE + "\n")
    assert client.get("/api/suscripciones/admin", headers=ADMIN).status_code == 200


def test_una_base_trabada_no_congela_laboratorios(entorno):
    url = os.getenv("ANALITICA_DB_URL")
    if not url:
        pytest.skip("Solo aplica a PostgreSQL")
    import psycopg

    with TestClient(create_app(str(entorno / "t.db"), targets={"demo": "http://x"})) as client:
        assert pedir(client).status_code == 200
        with psycopg.connect(url) as trabada, ThreadPoolExecutor(12) as grupo:
            trabada.execute("SELECT pg_advisory_xact_lock(727401)")
            altas = [grupo.submit(pedir, client, f"{i:064x}") for i in range(8)]
            time.sleep(0.5)
            inicio = time.monotonic()
            assert client.get("/health").status_code == 200 and time.monotonic() - inicio < 2
            assert {a.result().status_code for a in altas} == {503}
        assert pedir(client, "f" * 64).status_code == 200
