"""Operación del recinto, límites, validaciones y aislamiento de la demostración."""

from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import date, datetime, timedelta
from threading import Barrier

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session

from alembic import command
from app import time_slots
from app.main import create_app
from app.models import Block, Booking, Court, DemoSpace, Schedule, Service, User
from app.sandbox import purge_expired
from app.seed import PUBLISHED, close_published_accounts, seed
from app.time_slots import CHILE, now_utc, slot_time, today_chile
from tests.conftest import ADMIN_EMAIL, DAY, PASSWORD
from tests.helpers import login, reserve, signup

WEEKDAY = date.fromisoformat(DAY).weekday()
HUGE = 99_999_999_999


@pytest.fixture()
def client(app):
    with TestClient(app) as client:
        assert login(client).status_code == 200
        yield client


@pytest.fixture()
def admin(app):
    with TestClient(app) as admin:
        assert login(admin, ADMIN_EMAIL).status_code == 200
        yield admin


# --- Entradas inválidas y límites


def test_out_of_range_input_is_rejected_instead_of_failing(app, client, admin):
    visitor = TestClient(app, raise_server_exceptions=False)
    assert visitor.get(f"/api/services/{HUGE}/availability?day={DAY}").status_code == 422
    assert visitor.get(f"/api/availability?day={DAY}&service_id={HUGE}").status_code == 422
    assert reserve(client, service_id=HUGE).status_code == 422
    assert client.get(f"/api/bookings/{HUGE}/receipt").status_code == 422
    assert client.delete(f"/api/bookings/{HUGE}").status_code == 422
    for day in ["9999-12-31", "0001-01-01"]:
        for path in ["occupancy?day=", "agenda?day=", "bookings?day="]:
            assert admin.get(f"/api/admin/{path}{day}").status_code == 422
    assert admin.get("/api/admin/courts/77/schedule").status_code == 404
    assert admin.get("/api/admin/courts/77/blocks").status_code == 404
    assert admin.get("/api/admin/bookings?q=%00").status_code == 200


def test_validation_messages_are_specific_and_do_not_echo_the_password(app):
    visitor = TestClient(app)
    data = {"email": "ana@example.com", "name": "Ana", "password": "corta-77"}
    response = visitor.post("/api/auth/register", json=data)
    assert response.status_code == 422
    assert response.json()["message"] == "Contraseña: usa al menos 10 caracteres."
    assert "corta-77" not in response.text
    data = {"email": "a\x00b@example.com", "name": "Ana", "password": PASSWORD}
    response = visitor.post("/api/auth/register", json=data)
    assert response.status_code == 422
    assert response.json()["message"] == "El texto tiene caracteres no permitidos."


def test_repeated_wrong_passwords_are_throttled_per_address_and_account(app):
    attacker = TestClient(app, headers={"X-Forwarded-For": "1.1.1.1, 9.9.9.9"})
    codes = [login(attacker, ADMIN_EMAIL, "incorrecta").status_code for _ in range(9)]
    assert codes == [401] * 8 + [429]
    blocked = login(attacker, ADMIN_EMAIL)
    assert blocked.status_code == 429 and int(blocked.headers["Retry-After"]) > 0
    # Cambiar el primer salto de la cabecera no sirve: cuenta el que agrega el proxy.
    forged = TestClient(app, headers={"X-Forwarded-For": "7.7.7.7, 9.9.9.9"})
    assert login(forged, ADMIN_EMAIL).status_code == 429
    assert login(TestClient(app, headers={"X-Forwarded-For": "8.8.8.8"}), ADMIN_EMAIL).status_code == 200


def test_security_headers_and_cross_site_requests(app):
    visitor = TestClient(app)
    response = visitor.get("/api/services")
    assert "frame-ancestors 'none'" in response.headers["Content-Security-Policy"]
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["Cache-Control"] == "no-store"
    assert "cdn.jsdelivr.net" in visitor.get("/api/docs").headers["Content-Security-Policy"]
    forged = {"Sec-Fetch-Site": "same-site"}
    assert visitor.post("/api/auth/logout", headers=forged).status_code == 403
    assert visitor.get("/api/health", headers={"Sec-Fetch-Site": "cross-site"}).status_code == 200


def test_only_health_is_readable_from_other_sites(app, settings):
    origin = {"Origin": "https://gervasio.sbs"}
    visitor = TestClient(app)
    health = visitor.get("/api/health", headers=origin)
    assert health.status_code == 200 and health.json() == {"ok": True}
    assert health.headers["Access-Control-Allow-Origin"] == "*"
    assert "Access-Control-Allow-Credentials" not in health.headers
    for path in ["/api/services", "/api/auth/session", "/api/auth/me", "/api/admin/courts", "/api/nada"]:
        assert "Access-Control-Allow-Origin" not in visitor.get(path, headers=origin).headers, path

    # Sin base también se puede leer el estado, y no revela la conexión.
    broken = create_app(replace(settings, database_url="postgresql+psycopg://x:clave-x@127.0.0.1:9/nada"))
    down = TestClient(broken).get("/api/health", headers=origin)
    assert down.status_code == 503 and down.json() == {"ok": False}
    assert down.headers["Access-Control-Allow-Origin"] == "*"


def test_session_endpoint_answers_without_a_session(app, client):
    assert TestClient(app).get("/api/auth/session").json() == {
        "account": None,
        "demo_available": True,
        "demo_expires_at": None,
    }
    assert client.get("/api/auth/session").json()["account"]["name"] == "Camila Rojas"


# --- Reservas


def test_client_cannot_hoard_slots(client):
    assert [reserve(client, hour=hour).status_code for hour in range(8, 14)] == [201] * 6
    refused = reserve(client, hour=14)
    assert refused.status_code == 409 and "hasta 6 reservas" in refused.json()["detail"]
    booking = client.get("/api/bookings").json()[0]
    assert client.delete(f"/api/bookings/{booking['id']}").status_code == 200
    assert reserve(client, hour=14).status_code == 201


def test_parallel_requests_cannot_exceed_the_limit(app, client):
    for hour in range(8, 13):
        assert reserve(client, hour=hour).status_code == 201
    barrier = Barrier(3)

    def submit(service_id):
        with TestClient(app, cookies=client.cookies) as same_person:
            barrier.wait(timeout=10)
            return reserve(same_person, service_id, hour=15).status_code

    with ThreadPoolExecutor(3) as pool:
        assert sorted(pool.map(submit, [1, 2, 3])) == [201, 409, 409]


def test_repeating_the_same_booking_says_it_is_already_yours(app, client):
    assert reserve(client).status_code == 201
    assert "Ya tienes reservado" in reserve(client).json()["detail"]
    with TestClient(app) as other:
        signup(other)
        assert "Otra persona" in reserve(other).json()["detail"]


def test_price_change_while_deciding_is_not_confirmed_silently(client, admin):
    service = admin.get("/api/admin/services").json()[0]
    assert admin.put("/api/admin/services/1", json={**service, "price": 30000}).status_code == 200
    data = {"service_id": 1, "day": DAY, "hour": 9, "expected_price": 24000}
    refused = client.post("/api/bookings", json=data)
    assert refused.status_code == 409 and "$30.000" in refused.json()["detail"]
    assert client.get("/api/bookings").json() == []
    assert client.post("/api/bookings", json={**data, "expected_price": 30000}).status_code == 201


def test_past_and_far_slots_are_rejected_in_chilean_time(client, monkeypatch):
    # 21:30 en Santiago ya es el día siguiente en UTC: «hoy» debe seguir siendo el día chileno.
    today = today_chile()
    monkeypatch.setattr(time_slots, "now_utc", lambda: slot_time(today, 21) + timedelta(minutes=30))
    assert time_slots.today_chile() == today
    late = client.post("/api/bookings", json={"service_id": 1, "day": today.isoformat(), "hour": 21})
    assert late.status_code == 422 and late.json()["detail"] == "El horario ya pasó."
    monkeypatch.undo()
    far = (today_chile() + timedelta(days=61)).isoformat()
    assert client.post("/api/bookings", json={"service_id": 1, "day": far, "hour": 9}).status_code == 422


def test_started_booking_cannot_be_cancelled(client, engine):
    booking = reserve(client).json()
    with Session(engine) as session:
        session.get(Booking, booking["id"]).starts_at = now_utc() - timedelta(minutes=5)
        session.commit()
    refused = client.delete(f"/api/bookings/{booking['id']}")
    assert refused.status_code == 409 and "ya comenzó" in refused.json()["detail"]


def test_combined_availability_matches_the_single_endpoint(client):
    reserve(client, hour=10)
    items = client.get(f"/api/availability?day={DAY}&days=3").json()
    assert len(items) == 9
    single = client.get(f"/api/services/1/availability?day={DAY}").json()
    match = next(item for item in items if item["service_id"] == 1 and item["day"] == DAY)
    assert match["slots"] == single["slots"] and match["rates"] == single["rates"]
    edge = (today_chile() + timedelta(days=60)).isoformat()
    assert len(client.get(f"/api/availability?day={edge}&days=7&service_id=1").json()) == 1


# --- Administración


ADMIN_ROUTES = [
    ("GET", "bookings"),
    ("GET", f"bookings.csv?start={DAY}&end={DAY}"),
    ("GET", f"agenda?day={DAY}"),
    ("GET", f"occupancy?day={DAY}"),
    ("GET", f"report?start={DAY}&end={DAY}"),
    ("GET", "courts"),
    ("GET", "services"),
    ("GET", "users"),
    ("GET", "courts/1/schedule"),
    ("GET", "courts/1/blocks"),
    ("POST", "bookings"),
    ("POST", "bookings/1/cancel"),
    ("POST", "courts"),
    ("PUT", "courts/1"),
    ("POST", "services"),
    ("PUT", "services/1"),
    ("PUT", "courts/1/schedule"),
    ("PUT", "courts/1/week"),
    ("POST", "courts/1/blocks"),
    ("POST", "courts/1/blocks/range"),
    ("DELETE", "blocks/1"),
    ("PATCH", "users/1"),
]


def test_every_admin_route_checks_the_role_on_the_server(app, client):
    declared = {
        (method, route.path.removeprefix("/api/admin/"))
        for route in app.routes
        if route.path.startswith("/api/admin/")
        for method in route.methods
    }
    assert len(declared) == len(ADMIN_ROUTES), "Agrega la ruta nueva a ADMIN_ROUTES."
    visitor = TestClient(app)
    for method, path in ADMIN_ROUTES:
        assert visitor.request(method, f"/api/admin/{path}", json={}).status_code == 401, path
        assert client.request(method, f"/api/admin/{path}", json={}).status_code == 403, path


def test_agenda_filters_and_search_show_who_booked(client, admin):
    reserve(client, hour=9)
    phone = {
        "service_id": 2,
        "day": DAY,
        "hour": 10,
        "customer_name": "Rodrigo Pinto",
        "customer_phone": "+56 9 5555 0102",
    }
    assert admin.post("/api/admin/bookings", json=phone).status_code == 201
    assert admin.post("/api/admin/bookings", json=phone).status_code == 409
    assert admin.post("/api/admin/bookings", json={**phone, "customer_phone": "abc"}).status_code == 422
    assert admin.get("/api/bookings").json() == []  # No es una reserva personal de quien administra.

    board = admin.get(f"/api/admin/agenda?day={DAY}").json()["courts"]
    cell = next(cell for cell in board[0]["cells"] if cell["hour"] == 9)
    assert cell["state"] == "booked" and cell["booking"]["customer"] == "Camila Rojas"

    def found(query):
        response = admin.get(f"/api/admin/bookings?{query}")
        assert int(response.headers["X-Total-Count"]) == len(response.json())
        return [item["customer"] for item in response.json()]

    assert found(f"day={DAY}") == ["Camila Rojas", "Rodrigo Pinto"]
    assert found(f"day={DAY}&court_id=2") == ["Rodrigo Pinto"]
    assert found("q=5555") == ["Rodrigo Pinto"]
    assert found("q=camila") == ["Camila Rojas"]
    assert found("q=RY-1") == ["Camila Rojas"]
    assert found("q=%25") == []  # El comodín de LIKE se busca como texto.
    assert found("status=cancelled") == []
    limited = admin.get("/api/admin/bookings?limit=1")
    assert len(limited.json()) == 1 and limited.headers["X-Total-Count"] == "2"


def test_venue_cancellation_tells_the_client_why(client, admin):
    booking = reserve(client).json()
    url = f"/api/admin/bookings/{booking['id']}/cancel"
    assert admin.post(url, json={"reason": " "}).status_code == 422
    assert admin.post(url, json={"reason": "Corte de luz en el sector"}).status_code == 200
    seen = client.get("/api/bookings").json()[0]
    assert seen["cancelled_by"] == "venue" and seen["cancel_reason"] == "Corte de luz en el sector"
    second = reserve(client).json()
    assert client.delete(f"/api/bookings/{second['id']}").json()["cancelled_by"] == "client"


def test_courts_can_be_created_renamed_and_closed(client, admin):
    created = admin.post("/api/admin/courts", json={"name": "Pádel 2", "copy_schedule_from": 2})
    assert created.status_code == 201
    court_id = created.json()["id"]
    assert (
        admin.get(f"/api/admin/courts/{court_id}/schedule").json()
        == admin.get("/api/admin/courts/2/schedule").json()
    )
    assert admin.post("/api/admin/courts", json={"name": "Pádel 2"}).status_code == 409
    assert (
        admin.put(f"/api/admin/courts/{court_id}", json={"name": "Tenis | Cancha Parque"}).status_code == 409
    )

    booking = reserve(client).json()
    closing = {"name": "Fútbol 5 | Cancha Norte", "active": False}
    refused = admin.put("/api/admin/courts/1", json=closing)
    assert refused.status_code == 409 and "1 reserva próxima" in refused.json()["detail"]
    client.delete(f"/api/bookings/{booking['id']}")
    assert admin.put("/api/admin/courts/1", json=closing).status_code == 200
    assert [item["id"] for item in client.get("/api/services").json()] == [2, 3]
    assert reserve(client).status_code == 404


def test_new_schedule_keeps_and_reports_existing_bookings(client, admin):
    reserve(client, hour=9)
    days = [{"weekday": WEEKDAY, "hours": [20, 21]}, {"weekday": (WEEKDAY + 1) % 7, "hours": []}]
    saved = admin.put("/api/admin/courts/1/week", json={"days": days})
    assert saved.status_code == 200 and saved.json()["kept_bookings"] == 1
    occupancy = admin.get(f"/api/admin/occupancy?day={DAY}&court_id=1").json()
    assert (occupancy["scheduled"], occupancy["occupied"]) == (3, 1)
    cells = admin.get(f"/api/admin/agenda?day={DAY}").json()["courts"][0]["cells"]
    assert [(cell["hour"], cell["state"]) for cell in cells] == [(9, "booked"), (20, "open"), (21, "open")]
    twice = {"days": [days[0], days[0]]}
    assert admin.put("/api/admin/courts/1/week", json=twice).status_code == 422


def test_block_range_is_all_or_nothing(client, admin):
    url = "/api/admin/courts/1/blocks/range"
    data = {"start_day": DAY, "end_day": DAY, "from_hour": 8, "to_hour": 12, "reason": "Torneo"}
    booking = reserve(client, hour=9).json()
    refused = admin.post(url, json=data)
    assert refused.status_code == 409 and "09:00" in refused.json()["detail"]
    assert admin.get("/api/admin/courts/1/blocks").json() == []
    client.delete(f"/api/bookings/{booking['id']}")
    assert admin.post(url, json=data).json() == {"created": 4, "already_blocked": 0}
    assert admin.post(url, json={**data, "to_hour": 13}).json() == {"created": 1, "already_blocked": 4}
    assert admin.post(url, json={**data, "to_hour": 8}).status_code == 422
    assert reserve(client, hour=9).status_code == 409


def test_accounts_can_be_disabled_but_never_your_own(app, client, admin):
    listed = admin.get("/api/admin/users?q=camila").json()
    assert [user["email"] for user in listed] == ["cliente@reservaya.test"]
    assert "password_hash" not in listed[0]
    user_id, own_id = listed[0]["id"], admin.get("/api/auth/me").json()["id"]
    assert admin.patch(f"/api/admin/users/{own_id}", json={"role": "client"}).status_code == 409
    assert admin.patch("/api/admin/users/999", json={"active": False}).status_code == 404
    assert admin.patch(f"/api/admin/users/{user_id}", json={"active": False}).status_code == 200
    assert client.get("/api/bookings").status_code == 401  # La sesión abierta deja de servir al tiro.
    assert login(TestClient(app)).status_code == 403
    assert (
        admin.patch(f"/api/admin/users/{user_id}", json={"active": True, "role": "admin"}).status_code == 200
    )
    assert client.get("/api/admin/courts").status_code == 200
    assert admin.patch(f"/api/admin/users/{user_id}", json={"role": "client"}).status_code == 200
    assert client.get("/api/admin/courts").status_code == 403


def test_restart_survives_a_role_changed_from_the_panel(admin, engine):
    with Session(engine) as session:
        session.query(User).filter_by(email="cliente@reservaya.test").update({"role": "admin"})
        session.commit()
        seed(session, PASSWORD, ADMIN_EMAIL, PASSWORD)


def test_report_and_csv_export(app, client, admin):
    with TestClient(app) as other:
        data = {"email": "formula@example.com", "name": "=2+3;cmd", "password": PASSWORD}
        assert other.post("/api/auth/register", json=data).status_code == 201
        reserve(other, hour=18)
    reserve(client, 2, hour=9)
    report = admin.get(f"/api/admin/report?start={DAY}&end={DAY}").json()
    assert (report["bookings"], report["amount"], report["cancelled"]) == (2, 48800, 0)
    assert [item["hour"] for item in report["hours"]] == [9, 18]
    export = admin.get(f"/api/admin/bookings.csv?start={DAY}&end={DAY}")
    assert export.headers["content-type"].startswith("text/csv")
    assert '"\'=2+3;cmd"' in export.text and "Camila Rojas" in export.text
    late = (date.fromisoformat(DAY) + timedelta(days=100)).isoformat()
    assert admin.get(f"/api/admin/report?start={DAY}&end={late}").status_code == 422


def test_service_peak_percent_is_configurable(client, admin):
    service = admin.get("/api/admin/services").json()[0]
    assert service["peak_percent"] == 20
    assert admin.put("/api/admin/services/1", json={**service, "peak_percent": 0}).status_code == 200
    assert client.get(f"/api/services/1/availability?day={DAY}").json()["rates"]["18"] == 24000
    assert reserve(client, hour=18).json()["price"] == 24000


# --- Demostración


def snapshot(engine):
    """Todo lo que pertenece al recinto real."""
    with Session(engine) as session:
        courts = "SELECT id FROM courts WHERE demo_id IS NULL"
        queries = [
            f"SELECT * FROM {t} WHERE court_id IN ({courts}) ORDER BY id"
            for t in ["services", "schedules", "blocks", "bookings"]
        ]
        queries += [f"SELECT * FROM {t} WHERE demo_id IS NULL ORDER BY id" for t in ["courts", "users"]]
        return [session.execute(text(query)).all() for query in queries]


def test_demo_owner_cannot_reach_the_real_venue_or_another_demo(app, client, admin, engine):
    booking = reserve(client).json()
    block = admin.post(
        "/api/admin/courts/2/blocks", json={"day": DAY, "hour": 12, "reason": "Mantención"}
    ).json()
    client_id = client.get("/api/auth/me").json()["id"]
    before = snapshot(engine)
    with TestClient(app) as demo, TestClient(app) as other:
        assert demo.post("/api/demo", json={"role": "admin"}).status_code == 201
        assert other.post("/api/demo", json={"role": "admin"}).status_code == 201
        other_court = other.get("/api/admin/courts").json()[0]["id"]
        other_user = other.get("/api/admin/users").json()[-1]["id"]
        other_booking = other.get("/api/admin/bookings").json()[0]["id"]
        other_service = other.get("/api/admin/services").json()[0]
        services = admin.get("/api/admin/services").json()

        for court_id, service in [(1, services[0]), (other_court, other_service)]:
            path = f"/api/admin/courts/{court_id}"
            hour = {"day": DAY, "hour": 9, "reason": "Intruso"}
            span = {"start_day": DAY, "end_day": DAY, "from_hour": 8, "to_hour": 10, "reason": "Intruso"}
            week = {"weekday": 0, "hours": []}
            walk_in = {"service_id": service["id"], "day": DAY, "hour": 9, "customer_name": "Intruso"}
            attempts = [
                demo.get(f"{path}/schedule"),
                demo.get(f"{path}/blocks"),
                demo.get(f"/api/admin/occupancy?day={DAY}&court_id={court_id}"),
                demo.put(path, json={"name": "Intruso", "active": False}),
                demo.put(f"{path}/schedule", json=week),
                demo.put(f"{path}/week", json={"days": [week]}),
                demo.post(f"{path}/blocks", json=hour),
                demo.post(f"{path}/blocks/range", json=span),
                demo.post("/api/admin/services", json=service),
                demo.put(f"/api/admin/services/{service['id']}", json={**service, "price": 1}),
                demo.post("/api/admin/courts", json={"name": "Copia", "copy_schedule_from": court_id}),
                demo.post("/api/admin/bookings", json=walk_in),
                reserve(demo, service["id"]),
                demo.get(f"/api/services/{service['id']}/availability?day={DAY}"),
                demo.get(f"/api/availability?day={DAY}&service_id={service['id']}"),
            ]
            assert [response.status_code for response in attempts] == [404] * len(attempts)
        for booking_id in [booking["id"], other_booking]:
            assert demo.get(f"/api/bookings/{booking_id}/receipt").status_code == 404
            assert demo.delete(f"/api/bookings/{booking_id}").status_code == 404
            cancel = demo.post(f"/api/admin/bookings/{booking_id}/cancel", json={"reason": "Intruso"})
            assert cancel.status_code == 404
        assert demo.delete(f"/api/admin/blocks/{block['id']}").status_code == 404
        for user_id in [client_id, other_user]:
            assert demo.patch(f"/api/admin/users/{user_id}", json={"active": False}).status_code == 404

        listing = demo.get("/api/admin/bookings?limit=200").json()
        assert listing and booking["id"] not in {item["id"] for item in listing}
        assert all(
            user["email"].endswith("@demo.reservaya.test") for user in demo.get("/api/admin/users").json()
        )
        export = demo.get(f"/api/admin/bookings.csv?start={DAY}&end={DAY}").text
        assert "cliente@reservaya.test" not in export
        assert {court["id"] for court in demo.get("/api/admin/courts").json()}.isdisjoint(
            {1, 2, 3, other_court}
        )
    assert snapshot(engine) == before
    # Y al revés: el recinto real no ve nada de las demostraciones.
    assert len(admin.get("/api/admin/courts").json()) == 3
    assert len(admin.get("/api/admin/users").json()) == 2
    assert len(admin.get("/api/admin/bookings").json()) == 1
    assert len(TestClient(app).get("/api/services").json()) == 3
    assert admin.get(f"/api/admin/bookings/{other_booking}/cancel").status_code in {404, 405}
    assert admin.get(f"/api/bookings/{other_booking}/receipt").status_code == 404


def test_demo_roles_share_the_same_private_venue(app):
    with TestClient(app) as demo:
        demo.post("/api/demo", json={"role": "admin"})
        service = demo.get("/api/admin/services").json()[0]
        demo.put(f"/api/admin/services/{service['id']}", json={**service, "name": "Cancha del visitante"})
        report = demo.get(f"/api/admin/report?start={today_chile()}&end={DAY}").json()
        assert report["bookings"] > 0
        assert demo.post("/api/demo", json={"role": "client"}).json()["role"] == "client"
        assert demo.get("/api/services").json()[0]["name"] == "Cancha del visitante"
        assert demo.get("/api/admin/courts").status_code == 403
        email = demo.get("/api/auth/me").json()["email"]
        assert login(TestClient(app), email, "!").status_code == 401


def test_demo_can_be_disabled_and_is_limited(app, settings):
    visitor = TestClient(app)
    for _ in range(5):
        visitor.cookies.clear()
        assert visitor.post("/api/demo", json={"role": "client"}).status_code == 201
    visitor.cookies.clear()
    assert visitor.post("/api/demo", json={"role": "client"}).status_code == 429
    object.__setattr__(settings, "demo_spaces", False)
    try:
        assert visitor.post("/api/demo", json={"role": "admin"}).status_code == 404
    finally:
        object.__setattr__(settings, "demo_spaces", True)


def test_expired_demo_stops_working_before_it_is_removed(app, client, engine):
    with TestClient(app) as demo, Session(engine) as session:
        owner = demo.post("/api/demo", json={"role": "admin"}).json()
        assert demo.get("/api/admin/users").status_code == 200
        session.query(DemoSpace).update({"expires_at": now_utc() - timedelta(seconds=1)})
        session.commit()

        for path in ["/api/auth/me", "/api/bookings", "/api/admin/users", "/api/admin/bookings.csv"]:
            assert demo.get(path).status_code == 401, path
        assert "venció" in demo.get("/api/auth/me").json()["detail"]
        assert demo.post("/api/admin/courts", json={"name": "Tardía"}).status_code == 401
        state = demo.get("/api/auth/session").json()
        assert state["account"] is None and state["demo_expires_at"] is None
        # Sin sesión válida se ve el recinto principal, no la copia vencida.
        assert demo.get("/api/services").json() == TestClient(app).get("/api/services").json()

        # Cambiar de rol tampoco la revive: abre una copia nueva.
        again = demo.post("/api/demo", json={"role": "admin"})
        assert again.status_code == 201 and again.json()["id"] != owner["id"]
        assert demo.get("/api/admin/users").status_code == 200
    assert client.get("/api/auth/me").status_code == 200


@pytest.mark.parametrize(
    "email",
    [
        "dueno@reservaya.test",
        "jugador@reservaya.test",
        "  DUENO@ReservaYa.test ",
        "alguien@demo.reservaya.test",
        " Alguien@DEMO.reservaya.TEST",
    ],
)
def test_demo_emails_cannot_become_real_accounts(app, engine, email):
    visitor = TestClient(app)
    refused = signup(visitor, email)
    assert refused.status_code == 422 and "reservado" in refused.json()["detail"]
    assert visitor.get("/api/auth/me").status_code == 401
    with Session(engine) as session:
        assert session.scalar(select(User.id).where(User.email == email.strip().lower())) is None


def test_expired_demo_is_removed_completely(app, client, engine):
    reserve(client)
    before = snapshot(engine)
    with TestClient(app) as demo, Session(engine) as session:
        demo.post("/api/demo", json={"role": "admin"})
        session.query(DemoSpace).update({"expires_at": now_utc() - timedelta(minutes=1)})
        session.commit()
        purge_expired(session)
        session.commit()
        assert session.query(DemoSpace).count() == 0
        assert session.query(Court).count() == 3
        assert session.query(User).filter(User.demo_id.isnot(None)).count() == 0
        for model in [Block, Schedule, Service, Booking]:
            assert session.query(model).filter(model.court_id > 3).count() == 0
        assert demo.get("/api/auth/me").status_code == 401
    assert snapshot(engine) == before


# --- Migración


def test_migration_keeps_existing_data(app, engine, alembic_config):
    """Una base con datos de la versión publicada pasa a la nueva y puede volver."""
    engine.dispose()
    command.downgrade(alembic_config, "0001")
    try:
        with engine.begin() as connection:
            connection.execute(
                text(
                    "INSERT INTO bookings (user_id, service_id, court_id, starts_at, status, price, created_at)"
                    " VALUES (1, 1, 1, '2026-12-01T12:00Z', 'confirmed', 24000, '2026-11-30T12:00Z')"
                )
            )
        engine.dispose()
    finally:
        command.upgrade(alembic_config, "head")
    with Session(engine) as session:
        booking = session.query(Booking).one()
        assert booking.price == 24000 and booking.customer_name is None
        assert session.query(Court).filter(Court.active, Court.demo_id.is_(None)).count() == 3
        assert session.query(User).filter(User.active).count() == 2
        assert {service.peak_percent for service in session.query(Service)} == {20}


def test_chilean_clock_change_does_not_shift_or_repeat_slots():
    # 5 de septiembre de 2026: a las 24:00 el reloj avanza a la 1:00 del día 6.
    before, after = slot_time(date(2026, 9, 5), 22), slot_time(date(2026, 9, 6), 8)
    assert (after - before) == timedelta(hours=9)
    assert datetime.fromisoformat("2026-09-06T08:00").replace(tzinfo=CHILE) == after


def test_published_sample_accounts_are_closed_in_production(engine, app):
    with Session(engine) as session:
        # Con otra clave, la cuenta de administración sigue sirviendo.
        assert close_published_accounts(session) == 0
        session.execute(delete(User).where(User.email == "cliente@reservaya.test"))
        seed(session, PUBLISHED["cliente@reservaya.test"])
        assert close_published_accounts(session) == 1
        active = dict(session.execute(select(User.email, User.active)).tuples().all())
    assert active["cliente@reservaya.test"] is False
    assert active[ADMIN_EMAIL] is True
