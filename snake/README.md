# Snake

Juego de Snake del portafolio de Gervasio Torres, ambientado en el matorral
chileno: la serpiente es un guiño a la culebra de cola larga y la comida son
frutos de la zona. Se juega sin cuenta. Con cuenta se guardan partidas, logros y
puesto en el ranking.

- **Tres modos:** Clásico (con cerco), Sin paredes y Contrarreloj (60 segundos).
- **Desafío de hoy:** la misma semilla para todas las personas, con su propio
  ranking. Cambia a medianoche en Chile. La partida también cuenta en el ranking
  del modo que toque ese día.
- **Repeticiones:** cualquier partida del ranking se puede ver paso a paso.
- **Moderación:** panel para ocultar partidas y nombres, con bitácora.
- **Guía:** una lección jugable y una ronda de moderación de práctica.

## Diseño

La página es el amarillo del espino en flor y el tablero, un pedazo de suelo del
matorral visto desde arriba. Todo se dibuja con código, sin imágenes externas:

- `src/terrain.ts` pinta el suelo y el borde de cada modo (cerco de ramas, pasto
  abierto y tarde con un sol que marca el tiempo). Se pinta una vez por tamaño y se
  copia en cada cuadro. El desafío diario tiene además la flor nativa del día.
- `src/render.ts` dibuja la culebra y las frutas, que se distinguen por su forma.
- `src/Drawings.tsx` usa esos mismos dibujos en las miniaturas y la leyenda. La
  culebra de `Tail` mide con su largo: puntaje, avance o logro.

Nada se pone sobre el tablero, salvo la cuenta regresiva al volver de una pausa: los
mensajes van en el letrero de al lado, o de abajo en el teléfono.

## Guía

Siempre está en el menú (`#guia`). Se ofrece sin imponerse, se puede saltar, recuerda
el paso en el navegador y se puede repetir.

- **Jugar** (`src/lesson.ts`): seis pasos con el motor real en un terreno de práctica.
  Avanza al hacer cada acción. Chocar repite el paso. No pide pase ni envía nada.
- **Moderar** (`src/revision.ts`, `src/Practice.tsx`): cinco pasos con tres partidas
  inventadas. No consulta ni cambia el ranking.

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

### Usuarios de demostración

La pantalla **Entrar** los muestra, y **Guía** tiene una práctica para cada rol:

| Rol | Acceso | Qué puede hacer |
| --- | --- | --- |
| Jugador | Sin cuenta | Jugar todos los modos, el desafío y ver repeticiones |
| Moderador | `moderador` / `Moderador.Demo2026` | Mirar el panel de moderación, sin modificar nada |

`moderador` no es una cuenta de la base: el formulario reconoce esos datos y abre
`POST /api/auth/demo`, igual que el botón «Entrar como moderador». Por eso no
sirven en `POST /api/auth/login`. El nombre está reservado y nadie puede
registrarlo. No lo uses en `ADMIN_USUARIO`.

### Cuentas de desarrollo

`npm run db:ejemplo` crea diez jugadores ficticios; todos usan la clave
`serpiente2026` (por ejemplo, `Quila_Norte`). Se niega a correr con
`NODE_ENV=production`.

## Verificación

```bash
npm run check:api    # tipos del servidor
npm test             # motor, guía, verificación y API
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

El panel separa las partidas según qué conviene mirar antes: primero las de ruta casi
perfecta, después las de puntaje fuera de lo común. El orden se aplica dentro de cada
página y sale solo de las marcas.

Desde **Moderar** se pueden ocultar partidas, reemplazar nombres y sacar cuentas
del ranking. Nada se borra y todo queda en la bitácora. El servidor comprueba el
rol en la base en cada solicitud.

Cualquier visitante puede abrir el panel en **solo lectura** desde **Entrar** o
desde el ranking: ve el panel real, y el servidor rechaza todo intento de modificar.

El ranking es público, así que esa visita no debe poder averiguar a quién se está
revisando. Para ella, todas las partidas que siguen en el ranking se ven iguales,
marcadas o no: sin id, nombre, modo, puntaje, fecha ni repetición, y en un orden
aleatorio. Las retiradas se ven completas, sin nombre y con un id cifrado que solo
sirve en esa sesión. Tampoco recibe motivos ni nombres ocultos, y los totales por
cuenta cuentan solo lo público.

**Límite conocido:** las marcas automáticas salen de reglas que están en este
repositorio. Quien las aplique a una repetición pública puede calcular la marca por
su cuenta; el panel no se la confirma.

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
