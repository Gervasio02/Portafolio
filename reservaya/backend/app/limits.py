from collections import defaultdict, deque
from math import ceil
from threading import Lock
from time import monotonic

from fastapi import HTTPException, Request


class RateLimiter:
    """Ventana deslizante en memoria. Alcanza para una réplica; con varias, cada una cuenta aparte."""

    def __init__(self) -> None:
        self._events: dict[tuple[str, str], deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, name: str, key: str, limit: int, seconds: int, record: bool = True) -> None:
        now = monotonic()
        with self._lock:
            if len(self._events) > 5000:
                self._events = defaultdict(
                    deque, {k: v for k, v in self._events.items() if v and v[-1] > now - 3600}
                )
            events = self._events[(name, key)]
            while events and events[0] <= now - seconds:
                events.popleft()
            if len(events) >= limit:
                wait = ceil(events[0] + seconds - now)
                minutes = max(1, ceil(wait / 60))
                raise HTTPException(
                    429,
                    f"Demasiados intentos seguidos. Prueba de nuevo en {minutes} "
                    f"{'minuto' if minutes == 1 else 'minutos'}.",
                    headers={"Retry-After": str(max(1, wait))},
                )
            if record:
                events.append(now)

    def record(self, name: str, key: str) -> None:
        with self._lock:
            self._events[(name, key)].append(monotonic())

    def clear(self, name: str, key: str) -> None:
        with self._lock:
            self._events.pop((name, key), None)


def client_ip(request: Request) -> str:
    """El último salto de X-Forwarded-For lo escribe el proxy del hospedaje; los anteriores, cualquiera."""
    forwarded = request.headers.get("x-forwarded-for", "")
    hops = [hop.strip() for hop in forwarded.split(",") if hop.strip()]
    if hops:
        return hops[-1][:64]
    return request.client.host if request.client else "desconocido"
