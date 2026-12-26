# ReservaYa

Reservas para un centro deportivo ficticio de Rancagua, Chile. Quien juega ve los turnos de una hora de cada cancha y reserva el suyo; quien administra el recinto lleva la agenda, las canchas, los precios, los horarios y las cuentas. Dos personas nunca se quedan con el mismo turno, aunque confirmen en el mismo segundo.

**Tecnologías:** React, TypeScript, Vite, React Router, TanStack Query, Tailwind CSS, FastAPI, SQLAlchemy, PostgreSQL y Alembic.

## Qué hace

**Jugador**

- Portada que responde desde qué hora hay cancha. El recinto se ve desde arriba: al tocar una hora se encienden las canchas libres, y el tablero muestra el día completo con el precio de cada turno y la hora punta. Filtra por deporte y, si hoy ya no quedan turnos, muestra mañana.
- Reserva con el precio a la vista, hasta 60 días antes y con un máximo de 6 reservas próximas por cuenta.
- Mis reservas: lo próximo que juegas y hasta cuándo puedes cancelar, comprobante imprimible para mostrar en recepción, archivo para el calendario y cancelación hasta que empiece el turno.

**Dueño del recinto** (`/admin`)

- Recepción: quién juega ahora, quién llega después, cuántos turnos quedan libres y el tablero del día. Al tocar una hora se anota una reserva hecha por teléfono, se cierra el turno o se cancela una reserva con motivo.
- Reservas: búsqueda por nombre, correo, teléfono o código, con filtros por fecha, cancha y estado.
- Canchas y precios: crear, renombrar o cerrar canchas; precio y recargo de 18:00 a 22:00 por servicio.
- Horarios y cierres: semana completa y cierres por rango de horas.
- Cuentas: cambiar el rol o desactivar una cuenta.
- Resumen por fechas y descarga CSV para Excel.

## Usuarios de demostración

`/ingresar` es el mesón de recepción, con un usuario listo a cada lado. Se entra con su botón o escribiéndolo en el formulario:

| Rol | Usuario | Clave | Llega a |
|---|---|---|---|
| Dueño del recinto | `dueno@reservaya.test` | `Dueno.Demo2026` | `/admin` |
| Jugador | `jugador@reservaya.test` | `Jugador.Demo2026` | `/` |

Son alias públicos definidos en `frontend/src/perfiles.tsx`, no cuentas guardadas: la web los reconoce y llama a `POST /api/demo`, así que no sirven en `/api/auth/login`, y el registro rechaza esos correos y el dominio `@demo.reservaya.test`. Cada ingreso abre un recinto privado con datos ficticios que vence a las 4 horas: desde ese momento la sesión se rechaza, y la copia se borra cuando alguien abre otra. Lo que se cambie ahí no lo ve nadie más ni toca el recinto principal.

La barra superior cambia de rol dentro del mismo recinto. La portada ofrece lo mismo con «Probar como dueño» y «Probar como jugador». Con `DEMO_SPACES=false`, los usuarios no se muestran y el servidor rechaza la demostración.

### Guía paso a paso

Al entrar al recinto de prueba, una pizarra ofrece un recorrido con acciones reales:

- **Jugador (6 pasos):** mirar otra hora, elegir turno, reservar, abrir el comprobante, revisar el plazo y cancelar.
- **Dueño (5 pasos):** ver quién viene, cerrar un turno, entrar a los precios, cambiar uno y volver a abrir el turno.

Cada paso avanza cuando la acción se completa; también hay «Ya lo hice». «Muéstrame dónde» lleva el foco al control marcado. Se puede pausar, retomar o repetir desde la barra superior. El avance queda en el navegador (`localStorage`, clave `reservaya-guia`). Los pasos y las reglas de avance están en `frontend/src/guia.ts` y la pizarra en `frontend/src/Guide.tsx`.

No hay pagos reales y el comprobante no tiene validez tributaria.

## Demo local con Docker

Desde la carpeta `reservaya`:

```bash
docker compose up --build
```

- Aplicación: [http://localhost:8000](http://localhost:8000).
- Documentación de la API: [http://localhost:8000/api/docs](http://localhost:8000/api/docs).
- Cliente local: `cliente@reservaya.test` / `CanchaDemo2026`.
- Administración local: `admin@reservaya.test` / `AdminDemo2026`.

Estas cuentas sí existen en la base, son de muestra y solo para el entorno local: con `COOKIE_SECURE=true` se desactivan al arrancar si conservan la clave publicada. La semilla crea tres canchas con sus horarios la primera vez y conserva lo que ya exista. El correo de confirmación se simula en el registro de la API.

## Desarrollo

Levanta PostgreSQL con `docker compose up -d db`. Sin Docker, sirve cualquier PostgreSQL 16 o superior con las bases `reservaya` y `reservaya_test`; en Windows, `node scripts/local/levantar.mjs` desde la raíz trae uno embebido.

Desde `backend`:

```bash
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements-dev.txt
export DATABASE_URL=postgresql+psycopg://reservaya:reservaya_local@127.0.0.1:5434/reservaya
export JWT_SECRET=reservaya-local-only-use-a-different-key-in-production
export COOKIE_SECURE=false
alembic upgrade head
DEMO_PASSWORD=CanchaDemo2026 ADMIN_EMAIL=admin@reservaya.test ADMIN_PASSWORD=AdminDemo2026 python -m app.seed
uvicorn app.main:create_app --factory --reload --port 8000
```

En otra terminal, desde `frontend`:

```bash
npm ci
npm run dev
```

Vite atiende en `localhost:5174` y envía `/api` al puerto 8000 (cámbialo con la variable `API_URL`). Se recomienda Node 24.

### Migraciones

| Versión | Contenido |
|---|---|
| `0001` | Cuentas, canchas, servicios, horarios, cierres y reservas |
| `0002` | Recintos de prueba, canchas y cuentas activas, recargo por servicio, reservas por teléfono y motivo de cancelación |

`0002` solo agrega columnas con valores por omisión y conserva los datos. Al revertirla se borran los recintos de prueba.

## Pruebas y calidad

Desde `backend` con el entorno virtual activo:

```bash
export RESERVAYA_TEST_DATABASE_URL=postgresql+psycopg://reservaya:reservaya_local@127.0.0.1:5434/reservaya_test
ruff check app alembic tests
ruff format --check app alembic tests
pytest --cov=app --cov-report=term-missing --cov-fail-under=70
```

La base de pruebas debe terminar en `_test` porque se vacía entre casos. Las pruebas cruzan reservas simultáneas, cierres contra reservas, el tope por cuenta, el cambio de hora de Chile, los permisos de cada ruta y el aislamiento entre recintos de prueba.

Desde `frontend`:

```bash
npm run lint
npm test
npm run build
```

## API

| Método y ruta | Función |
|---|---|
| GET `/api/health` | Salud: 200 o 503. Es la única ruta que se puede leer desde otros sitios (CORS) |
| POST `/api/auth/register`, `/login`, `/logout` | Crear cuenta, entrar y salir |
| GET `/api/auth/session`, `/api/auth/me` | Sesión actual (`session` responde 200 aunque no haya) |
| POST `/api/demo` | Abrir el recinto de prueba o cambiar de rol dentro de él |
| GET `/api/services` | Servicios publicados |
| GET `/api/availability?day=&days=&service_id=` | Turnos de todas las canchas, uno o varios días |
| GET `/api/services/{id}/availability?day=` | Turnos de un servicio |
| GET / POST `/api/bookings`, DELETE `/api/bookings/{id}` | Historial, reserva y cancelación |
| GET `/api/bookings/{id}/receipt` | Comprobante, solo para el titular o la administración |

Con rol de administración, todas bajo `/api/admin`:

| Método y ruta | Función |
|---|---|
| GET / POST `/bookings`, POST `/bookings/{id}/cancel` | Buscar, anotar por teléfono y cancelar con motivo |
| GET `/agenda`, `/occupancy`, `/report`, `/bookings.csv` | Agenda, ocupación, resumen y descarga |
| GET / POST `/courts`, PUT `/courts/{id}` | Canchas |
| GET / POST `/services`, PUT `/services/{id}` | Servicios y precios |
| GET / PUT `/courts/{id}/schedule`, PUT `/courts/{id}/week` | Horario por día o semana completa |
| GET / POST `/courts/{id}/blocks`, POST `/courts/{id}/blocks/range`, DELETE `/blocks/{id}` | Cierres |
| GET `/users`, PATCH `/users/{id}` | Cuentas |

Los errores llegan en español en `detail`; si falla la validación de un campo, el texto viene en `message`. El rol y el recinto se comprueban en el servidor en cada ruta.

**Límites:** 8 ingresos fallidos por cuenta e IP (40 por IP) cada 10 minutos, 20 registros y 5 recintos de prueba por IP cada hora, 60 recintos de prueba abiertos a la vez.

Consulta el [modelo de datos y las decisiones](docs/design.md).

Capturas con datos de muestra: [turnos](docs/screenshots/catalogo.png), [reserva](docs/screenshots/reserva.png), [agenda del recinto](docs/screenshots/admin.png) y [vista móvil](docs/screenshots/movil.png).

## Despliegue público

La aplicación se empaqueta como una imagen Docker con frontend y API bajo el mismo dominio. Puede correrse en un servicio de contenedores que soporte HTTPS y con una base PostgreSQL accesible mediante TLS.

1. Construye la imagen desde `reservaya` con `docker build -t reservaya:1.0.0 .`. Crea una BD PostgreSQL exclusiva para ReservaYa y guarda su conexión con TLS.
2. Configura las variables privadas en el hospedaje. Usa `DATABASE_URL` con `sslmode=require`, `JWT_SECRET` (32 bytes o más, por ejemplo `openssl rand -hex 32`), `COOKIE_SECURE=true` y tus credenciales administrativas en `ADMIN_EMAIL` y `ADMIN_PASSWORD`. La contraseña debe tener al menos 10 caracteres. `DEMO_PASSWORD` es opcional y crea solo una cuenta cliente de muestra. `DEMO_SPACES=false` apaga los recintos de prueba (por omisión están activos).
3. Configura el puerto 8000 (o define `PORT`), el endpoint de salud `/api/health` y una réplica. Los límites de intentos se guardan en memoria: con varias réplicas, cada una cuenta aparte. Arranca la imagen con HTTPS. El arranque aplica migraciones Alembic, incorpora el seed inicial y atiende la API y la web.
4. Comprueba desde el dominio HTTPS que se carguen las canchas y que se pueda iniciar sesión, crear una reserva y verla en el historial. Verifica el acceso administrativo desde una sesión independiente.
5. Si el despliegue usa servicios de pago, verifica antes los créditos, las cuotas y el costo de mantener PostgreSQL y el contenedor. Los contenedores y PostgreSQL también se pueden alojar en un mismo servidor con Docker y un proxy de HTTPS, configurando credenciales propias, respaldo de la BD y acceso privado para PostgreSQL.

## Pendiente

Recordatorios por correo, lista de espera, recuperación de contraseña y cierre de sesión en todos los dispositivos.
