# Interrogatorio

Juego de deducción en español ambientado en el Hotel Ónix. A las 22:00 alguien
abrió una puerta con su tarjeta; diez minutos después había un cuerpo. Hay 25
preguntas y tres pruebas para descubrir quién fue. API en FastAPI, interfaz en
React y un motor de reglas determinista, sin servicios de IA.

> Demo pública:
> <https://interrogatorio-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/>

## Cómo se juega

1. **Pruebas.** En la escena quedaron tres rasgos: color de tarjeta, mano y
   calzado. Ninguna prueba nombra a nadie.
2. **Interrogar.** Se pregunta por temas o con palabras propias. Repetir una
   pregunta, o hacer una que no se entiende, no gasta.
3. **Cotejar.** Con la prueba a la vista nadie miente sobre ese rasgo. La libreta
   se llena sola; descartar personas es trabajo del jugador.
4. **Acusar.** Solo una persona calza con las tres pruebas. Hacen falta al menos
   3 preguntas y la acusación es definitiva.

| Dificultad | Personas | Pruebas por encontrar | Quién miente |
| ---------- | -------- | --------------------- | ------------ |
| Fácil      | 3        | Ninguna               | Quien lo hizo, sobre dónde estaba |
| Medio      | 4        | 1                     | Además niega un rasgo hasta ver la prueba |
| Difícil    | 5        | 2                     | Además alguien inocente miente sobre dónde estaba |

Puntaje de un acierto: 100, menos 2 por pregunta y menos 15 por cada prueba sin
cotejar con la persona acusada (mínimo 10). Una acusación equivocada vale 0.

## Levantarlo en local (un solo proceso)

Python 3.12 y Node.js 20 o superior. Desde esta carpeta, en PowerShell:

```powershell
cd frontend; npm ci; npm run build; cd ..
cd backend; python -m pip install -r requirements.txt
$env:STATIC_DIR="../frontend/dist"; $env:ADMIN_CLAVE="clave-local-de-pruebas"
python -m uvicorn app.main:app --port 4105
```

Abre <http://localhost:4105>. Usa SQLite en `backend/interrogatorio.db`. Sin
`JWT_SECRET` las sesiones se pierden al reiniciar.

La interfaz compilada llama a la API en su mismo dominio. `VITE_API_URL` solo
hace falta si la API está en otra dirección; en ese caso, agrega el dominio de la
interfaz a `CORS_ORIGINS`.

Para desarrollar con recarga: `python -m uvicorn app.main:app --reload` en
`backend` y `npm run dev` en `frontend` (la interfaz llama a
`http://localhost:8000`).

Con Docker: `docker compose up --build` y <http://localhost:8080> (PostgreSQL).

## Usuarios

`#/ingresar` es el libro de registro del hotel, con los usuarios listos para probar:

| Usuario de demostración | Clave | Entra como |
| ----------------------- | ----- | ---------- |
| Jugador (botón) | No usa | Invitado |
| `observador` | `Observador.Demo2026` | Observador de la administración |

La clave del observador es pública: no es una cuenta de la base, sino un atajo de
la interfaz a `POST /admin/demo`, que entrega una sesión de solo consulta. Solo
mira porque el panel contiene partidas de otras personas. Nadie puede registrar
una cuenta con ese nombre.

| Rol | Cómo entra | Qué puede hacer |
| --- | ---------- | --------------- |
| Invitado | «Jugar como invitado» o «Entrar como jugador» | Jugar; sus casos duran 30 días en ese navegador |
| Cuenta | Registro propio | Lo mismo, desde cualquier equipo, y entrar al ranking |
| Observador | `#/ingresar`, o `#/admin` sin clave | Ver estadísticas, partidas y expedientes; no cambia nada |
| Administrador | `#/admin` con `ADMIN_CLAVE` | Además borra partidas y cuentas, limpia invitados antiguos y gestiona expedientes |

El observador no ve nombres de cuentas, notas ni la solución de casos abiertos.
Los permisos se comprueban en el servidor en cada petición.

## Guía

Al entrar, un recado rosado de conserjería ofrece la guía. Va dentro de la página,
al lado del control que explica, y avanza cuando la persona hace la acción.

- **Jugador (7 pasos):** abre un caso fácil de práctica y lo acompaña hasta la
  acusación. Es una partida normal pedida por número, así que el servidor no la
  suma al ranking y sus 25 preguntas son aparte de las de otros casos. La guía no
  pregunta por el jugador ni compara respuestas: el navegador no conoce la solución.
- **Observador (5 pasos):** recorre el libro del turno, de los aciertos por
  dificultad a los expedientes.

«Guía» la retoma o la repite. El avance se guarda en `localStorage`
(`interrogatorio_guia`). Los pasos están en `frontend/src/pasos.ts`.

## Diseño

Tres objetos del Hotel Ónix ordenan la interfaz: el **tablero de llaves** (personas
y casos), el **libro de registro** en papel verde de contabilidad (ingreso, libreta,
ranking y turno) y el **recado** rosado (solo la guía). Limelight se usa en títulos y
números de habitación; el resto, en Atkinson Hyperlegible. Retratos y pruebas son SVG
propios de `frontend/src/Objetos.tsx` y no muestran manos, zapatos ni tarjetas de las
personas, para no parecer pistas.

## API

- `POST /auth/guest`, `/auth/register`, `/auth/login`. Con el token de invitado
  en la cabecera, registro e inicio de sesión se llevan sus casos.
- `GET /cases`, `POST /games`, `GET /games`, `GET /games/{id}`
- `POST /games/{id}/question` (SSE), `PUT /games/{id}/notes`,
  `POST /games/{id}/accuse`
- `GET /ranking?difficulty=facil|medio|dificil`
- `POST /admin/session`, `/admin/demo`, `/admin/purge`; `GET /admin/summary`,
  `/admin/games`, `/admin/users`, `/admin/cases`; `POST`/`PUT /admin/cases`
- `GET /health` (proceso; única ruta legible desde cualquier origen, para que el
  portal muestre el estado real) y `GET /ready` (proceso y base de datos)

El contrato completo está en `/docs`.

## Arquitectura

| Archivo (`backend/app`) | Contenido |
| ----------------------- | --------- |
| `engine.py`     | Verdad del caso, testimonios, puntaje y garantías (`validate_case`) |
| `engine_v1.py`  | Reglas anteriores, solo para partidas antiguas |
| `modelos.py`    | Tablas y migración aditiva al arrancar |
| `seguridad.py`  | Contraseñas, tokens y permisos |
| `limites.py`    | Límite de peticiones |
| `main.py`, `admin.py` | Rutas |

**Migraciones.** Al arrancar se crean las tablas que falten y se agregan las
columnas nuevas a `games`; nunca se borra ni reescribe una fila.

## Seguridad y límites

- Argon2, mensajes iguales para usuario inexistente y clave incorrecta.
- Límite por IP y minuto: registro 5, inicio de sesión 10, invitados 20, casos
  nuevos 20 (y 300 al día), lista de casos 60, acciones de juego 120, clave de administración 5
  y 600 en total. Además, 10 contraseñas equivocadas por cuenta e IP cada diez
  minutos (300 por cuenta entre todas las IP). Responde `429` con `Retry-After`.
  La IP es la última de `X-Forwarded-For`, la que agrega Azure; en IPv6, su /64.
- Los hashes de Argon2 (64 MB cada uno) se calculan de a uno, para que varios
  ingresos simultáneos no agoten la memoria del contenedor.
- Los casos de invitados con más de 30 días se borran al iniciar la app: su pase
  ya venció y nadie puede volver a abrirlos.
- Los tokens dejan de valer si se borra la cuenta o cambia `ADMIN_CLAVE`.
- Hasta 30 casos abiertos por persona y 32 KB por petición.
- Política de contenido (CSP) sin recursos externos.
- El limitador vive en memoria: sirve para una réplica.
- El código es público: quien conozca el código de un caso puede calcular su
  solución. Por eso se entrega al cerrarlo y repetirlo no suma al ranking.

## Producción

`Dockerfile` compila la interfaz y la sirve desde FastAPI en el puerto 8000.

| Variable       | Uso |
| -------------- | --- |
| `APP_ENV`      | `production` exige `JWT_SECRET` |
| `JWT_SECRET`   | Aleatorio, de 32 caracteres o más |
| `DATABASE_URL` | Por defecto SQLite en `/data`; acepta PostgreSQL |
| `ADMIN_CLAVE`  | Opcional, 16 caracteres o más. Sin ella solo existe el observador |
| `CORS_ORIGINS` | Solo si otra web llama a la API |
| `RATE_LIMIT`   | `off` lo desactiva (solo pruebas) |

El flujo `.github/workflows/interrogatorio.yml` prueba y, en `main`, publica.

## Pruebas

- `backend`: `python -m pytest` (319 pruebas, con base temporal). Para correrlas
  en PostgreSQL, define `INTERROGATORIO_PRUEBAS_DB` con una base vacía.
- `frontend`: `npm test` (pasos de la guía, requiere Node.js 22.18 o superior) y
  `npm run build` (comprueba tipos y compila).

Tipografías Limelight y Atkinson Hyperlegible, servidas desde la app (licencia
SIL OFL).
