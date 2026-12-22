# Snake

Juego de Snake del portafolio de Gervasio Torres, ambientado en el matorral
chileno: la serpiente es un guiño a la culebra de cola larga y la comida son
frutos de la zona. Se juega sin cuenta. Con cuenta se guardan partidas, logros y
puesto en el ranking.

- **Tres modos:** Clásico (con cerco), Sin paredes y Contrarreloj (60 segundos).
- **Desafío de hoy:** la misma semilla para todas las personas, con su propio
  ranking. Cambia a medianoche en Chile.
- **Repeticiones:** cualquier partida del ranking se puede ver paso a paso.
- **Moderación:** panel para ocultar partidas y nombres, con bitácora.

## Ejecución

Necesitas Node.js 22 o superior y PostgreSQL.

```bash
cp .env.example .env        # cambia ACCESS_SECRET
npm ci
npx prisma generate
npx prisma migrate deploy
npm run db:ejemplo          # opcional: jugadores y partidas ficticias
npm run dev:api             # API en http://localhost:3001
npm run dev                 # juego en http://localhost:5173 (otra terminal)
```

Vite reenvía `/api` a `http://localhost:3001`; si la API está en otro lugar,
define `API_LOCAL`. Con Docker, `docker compose up --build` sirve el juego en
`http://localhost:8080`.

Sin PostgreSQL ni Docker, instala `embedded-postgres` en una carpeta fuera del
repositorio y levántalo con
`node scripts/postgres-local.mjs <carpeta> 5444`. Crea las bases `snake` y
`snake_pruebas` (usuario y clave `snake`).

Para probarlo igual que en producción (un solo puerto), ejecuta `npm run build` y
luego `node --import tsx server/index.ts` con `NODE_ENV=production`.

### Variables de entorno

| Variable | Uso |
| --- | --- |
| `DATABASE_URL` | Conexión a PostgreSQL |
| `ACCESS_SECRET` | Firma sesiones y pases de partida (mínimo 32 caracteres) |
| `WEB_ORIGIN` | Origen autorizado por CORS |
| `PORT` | Puerto de la API (3001) |
| `ADMIN_USUARIO`, `ADMIN_CLAVE` | Opcionales. Crean la cuenta de moderación |
| `VITE_API_URL` | Opcional, al compilar: API en otro dominio |

### Cuentas de desarrollo

`npm run db:ejemplo` crea diez jugadores ficticios; todos usan la clave
`serpiente2026` (por ejemplo, `Quila_Norte`). Se niega a correr con
`NODE_ENV=production`.

## Verificación

```bash
npm run check:api    # tipos del servidor
npm test             # motor, verificación y API
npm run build
```

Las pruebas contra PostgreSQL se omiten si falta `SNAKE_PRUEBAS_POSTGRES`. Debe
apuntar a una base exclusiva, porque **se vacía al comenzar**:

```bash
SNAKE_PRUEBAS_POSTGRES="postgresql://snake:snake@localhost:5444/snake_pruebas?schema=public" npm test
```

## Cómo se verifica una partida

1. Al empezar, el servidor entrega un **pase** firmado de un solo uso con la
   semilla, el modo y la hora. Vence a las dos horas.
2. El navegador envía el pase, los giros y el puntaje.
3. El servidor vuelve a jugar la partida con `src/engine.ts`, que es
   determinista y compartido, y exige el mismo puntaje y un final real.
4. También compara el reloj: una partida que dura 50 segundos no puede llegar 10
   segundos después de pedir el pase.
5. Las rutas casi perfectas y los puntajes extraordinarios se guardan, pero
   quedan marcados para revisión.

**Límite conocido:** un programa que juegue en tiempo real y dé rodeos puede pasar
como una persona. Para eso existe la revisión manual.

Las partidas recuerdan la versión de reglas con que se jugaron (`rules`), así las
antiguas se siguen reproduciendo igual aunque cambie el motor.

## Moderación

La cuenta se crea al iniciar la API con `ADMIN_USUARIO` y `ADMIN_CLAVE`. Nunca
asciende a una cuenta ya registrada. Cambiar `ADMIN_CLAVE` y reiniciar cambia la
clave y cierra sus sesiones.

Quitar o cambiar `ADMIN_USUARIO` le retira el rol a la cuenta anterior.

Desde **Moderar** se pueden ocultar partidas, reemplazar nombres y sacar cuentas
del ranking. Nada se borra y todo queda en la bitácora. El servidor comprueba el
rol en la base en cada solicitud.

Cualquier visitante puede abrir el panel en **solo lectura** desde el ranking: ve
los datos reales sin los nombres ocultos ni los motivos, y el servidor rechaza
todo intento de modificar.

## Seguridad

Contraseñas con bcrypt, token de acceso de 15 minutos y sesión renovable en
cookie HttpOnly, guardada como hash y rotada en cada uso.
Cada cuenta conserva hasta diez sesiones y guarda hasta 200 partidas al día. Hay límites separados
para entrar, registrarse, renovar, pedir pases y guardar partidas. Los contadores
viven en memoria: sirven para una sola réplica.

## API

| Ruta | Acceso |
| --- | --- |
| `GET /api/health` | Público, legible desde cualquier origen |
| `POST /api/auth/register`, `/login`, `/refresh`, `/logout`, `/demo` | Público |
| `POST /api/games/ticket` | Público |
| `POST /api/games` | Cuenta |
| `GET /api/games/:id/replay` | Público |
| `GET /api/ranking?mode=classic\|wrap\|timed\|daily` | Público |
| `GET /api/ranking/me?mode=…` | Cuenta |
| `GET /api/profile`, `DELETE /api/profile` | Cuenta |
| `GET /api/admin/summary`, `/games`, `/players`, `/log` | Moderación o demostración |
| `PATCH /api/admin/games/:id`, `/players/:id` | Solo moderación |
