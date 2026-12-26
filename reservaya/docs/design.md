# Diseño de ReservaYa

El centro deportivo ficticio de Rancagua ofrece turnos de una hora para fútbol, pádel y tenis. La página busca reducir la coordinación manual: clientes y personal consultan la misma disponibilidad, y administración lleva desde ahí la agenda, los precios, los horarios y las cuentas.

| Persona | Historia | Criterio verificable |
|---|---|---|
| Cliente | Quiero encontrar una cancha disponible para jugar a la hora que necesito. | Filtrar deportes, elegir cancha y fecha, ver turnos libres y ocupados. |
| Cliente | Quiero confirmar o cancelar una reserva. | Se registra la reserva, aparece en mi historial y puedo cancelar antes del inicio. |
| Administrador | Quiero administrar los servicios y la disponibilidad. | Puedo cambiar días, horas, precios y bloquear una franja sin afectar el historial. |
| Administrador | Quiero anotar a quien llama por teléfono. | La reserva queda con nombre y teléfono y ocupa el turno en la web. |
| Visitante del portafolio | Quiero probar el panel sin cuenta ni miedo a romper algo. | Recibo un recinto propio que nadie más ve y que se borra a las 4 horas. |
| Centro deportivo | Quiero evitar reservas duplicadas. | Dos solicitudes simultáneas sobre la misma cancha y hora producen una confirmación y un conflicto. |

```mermaid
erDiagram
    DEMO_SPACE |o--o{ USER : isolates
    DEMO_SPACE |o--o{ COURT : isolates
    USER ||--o{ BOOKING : creates
    COURT ||--o{ SERVICE : offers
    COURT ||--o{ SCHEDULE : opens
    COURT ||--o{ BLOCK : blocks
    COURT ||--o{ BOOKING : hosts
    SERVICE ||--o{ BOOKING : prices
```

- `Court` representa el recurso físico. Varios servicios o tarifas pueden compartir la cancha.
- `Schedule` almacena la disponibilidad recurrente por día y hora local. `Block` almacena excepciones puntuales.
- `Booking` guarda el precio de la transacción, el inicio UTC y el estado. Un índice único parcial sobre `(court_id, starts_at)` impide dos confirmaciones, incluso si son servicios distintos. La cancelación cambia el estado y libera el turno conservando el historial.
- Las operaciones de reserva, bloqueo y administración de horarios adquieren un bloqueo de fila sobre la cancha en la transacción. La comprobación de bloqueos y la inserción se ejecutan después de adquirirlo. Se devuelve HTTP 409 si un conflicto impide confirmar.
- La zona lógica es `America/Santiago`. Las horas se convierten con `zoneinfo`; el calendario usa la misma zona. Se reserva con hasta 60 días de anticipación.
- Se usa Argon2 para contraseñas. El JWT vence en 4 horas y viaja por cookie HttpOnly y SameSite Strict, con Secure en producción. El rol se consulta en BD y se comprueba en los endpoints administrativos. La API y el frontend se sirven juntos para mantener un solo origen.
- `DemoSpace` es el recinto privado de un visitante. `users.demo_id` y `courts.demo_id` valen `NULL` en el recinto principal; todas las consultas de administración filtran por ese valor, así que un administrador de demo no puede leer ni cambiar datos ajenos. Los recintos vencidos se borran al crear uno nuevo.
- El tope de 6 reservas próximas bloquea la fila de la cuenta, para que dos pestañas no lo superen.
- El recargo vive en el servicio (`peak_percent`). La reserva envía el precio que la persona vio (`expected_price`): si cambió, se responde 409 en vez de cobrar otro monto.
- La API valida `Sec-Fetch-Site` en las operaciones que escriben, además de la cookie SameSite. Solo `/api/health` permite lectura desde otros sitios.

## Interfaz

La idea es el recinto de noche visto desde arriba: una cancha libre está encendida; una tomada queda en penumbra con sus jugadores. Cada una se dibuja a partir de sus medidas reales (`CourtDrawing.tsx`). El tablero (`Board.tsx`) pone el día completo en una franja de horas y en pantallas angostas la misma grilla se da vuelta. Fondo azul noche, líneas blancas, verde para el pasto, azul para el pádel y rojo ladrillo para el tenis; el amarillo pelota marca la selección, la hora punta y la acción principal. Lo blanco es papel: formularios, comprobante y diálogos. Títulos en Barlow Condensed, texto en Barlow, servidas desde la propia app. Los estados se distinguen también por texto, no solo por color.

## Rutas web

- `/`: turnos del día por cancha y filtro por deporte.
- `/cancha/:id`: semana, hora, precio y reserva. `?dia=` y `?hora=` conservan la elección al ingresar.
- `/reservas` y `/reservas/:id/comprobante`: historial, cancelación y comprobante imprimible.
- `/ingresar`: sesión, registro y recinto de prueba.
- `/admin/:seccion`: recepción, reservas, canchas, horarios, cuentas y resumen.

## Estructura y fases

`backend/app` contiene la API, modelos, autenticación y semilla. `backend/alembic` contiene las migraciones y `backend/tests` las pruebas de API. `frontend/src` contiene rutas, componentes y pruebas.

| Fase | Entrega | Commit sugerido |
|---|---|---|
| 1 | Dominio, historias, modelo y rutas | `docs: design court booking flows` |
| 2 | Sesión, catálogo, reserva y administración | `feat: implement court booking API` |
| 3 | Integración PostgreSQL y concurrencia | `test: cover booking and race conditions` |
| 4 | Cliente web y panel de administración | `feat: build booking and admin views` |
| 5 | Selector y flujo de confirmación | `test: cover customer booking flow` |
| 6 | Docker Compose y comprobaciones en CI | `build: add containers and CI` |
| 7 | README y arquitectura | `docs: explain local development and architecture` |
| 8 | Guía Docker y variables de despliegue | `docs: add container deployment guide` |
