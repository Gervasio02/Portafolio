from tests.conftest import DAY, PASSWORD


def login(client, email="cliente@reservaya.test", password=PASSWORD):
    return client.post("/api/auth/login", json={"email": email, "password": password})


def signup(client, email="nuevo@example.com"):
    return client.post("/api/auth/register", json={"email": email, "name": "Camila", "password": PASSWORD})


def reserve(client, service_id=1, hour=9):
    return client.post("/api/bookings", json={"service_id": service_id, "day": DAY, "hour": hour})
