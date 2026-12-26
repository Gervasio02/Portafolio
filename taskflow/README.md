# TaskFlow

Tablero Kanban colaborativo para equipos que coordinan entregas e incidencias.
El objetivo es detectar a tiempo el trabajo que puede bloquear una entrega.
Cada tablero puede describir su objetivo y tiene su propio propietario,
editores y lectores. PostgreSQL guarda tarjetas, prioridades, plazos y roles.

Sin sesión se ve la **portada pública** (`src/Portada.jsx`): una pizarra pequeña
con una entrega del viernes que se está atrasando. Los papeles se mueven ahí
mismo, con mouse o con botones, y la respuesta cambia según lo que quede listo.

**La semana** abre al iniciar sesión y ocupa el ancho: siete días divididos con
cinta y, pegado en el borde de hoy, lo atrasado hasta que alguien lo resuelve.
Debajo están quién lleva qué, los plazos de atención que se pasaron y el avance
de cada tablero.

## Diseño

La idea es la pizarra blanca de un equipo con entregas. Los colores tienen un
solo trabajo cada uno (`src/styles.css`):

| Color           | Claro     | Uso                                                 |
| --------------- | --------- | --------------------------------------------------- |
| Blanco pizarra  | `#f6f8fb` | Fondo                                               |
| Tinta de plumón | `#16181d` | Texto, botones, errores y avance                    |
| Cinta           | `#ffd234` | Divide días y columnas; marca lo de hoy y lo activo |
| Rojo            | `#b81414` | Solo lo atrasado                                    |
| Plumón azul     | `#1d4ed8` | Foco del teclado y lo que señala la guía            |
| Marco           | `#aab2be` | Borde de la pizarra y bandeja                       |

Los títulos usan Shantell Sans (SIL OFL 1.1), servida desde `src/fuentes/` junto
a su licencia; el resto, Instrument Sans. El límite de una columna se dibuja como
espacios: los punteados son los que quedan y, sin ninguno, no cabe otra tarjeta.
El modo oscuro mantiene los mismos papeles de cada color.

## Guía por rol

Al entrar con un usuario de demostración se ofrece una guía en la bandeja al pie
de la pizarra (`src/guia.jsx`). Nunca se abre sola.

- **Integrante, 6 pasos:** encuentra lo atrasado, le da responsable, lo mueve,
  topa con el límite, la termina y vuelve a la semana.
- **Administrador, 5 pasos:** revisa las cuentas, bloquea un acceso, busca un
  tablero, lo traspasa y mira el registro.

Cada paso dice qué hacer y por qué, señala el control exacto y avanza cuando la
acción ocurre de verdad; «Ya lo hice» sirve de salida. Dentro de un diálogo, el
paso se muestra en el mismo diálogo. El botón «Guía», arriba, la abre, la retoma o
la repite. El avance se guarda en el navegador por copia de demostración y rol.

## Demostración privada

Cada visitante recibe **su propia copia** de dos tableros ficticios: puede crear,
mover y borrar sin afectar a nadie. El espacio dura 24 horas y luego se elimina.
La pantalla de ingreso muestra dos usuarios listos para probar cada rol:

| Rol                   | Usuario                | Clave             |
| --------------------- | ---------------------- | ----------------- |
| Administrador         | `admin@taskflow.test`  | `Admin.Demo2026`  |
| Integrante del equipo | `equipo@taskflow.test` | `Equipo.Demo2026` |

Son alias públicos y no cuentas guardadas: la interfaz los reconoce y pide una
copia nueva con ese rol (`src/perfiles.jsx`). Con la API directa se usa
`POST /api/auth/demo`. Desde la barra superior se cambia de rol sin perder lo
hecho y se abre la guía de cada uno.

El administrador de demostración **sí administra, pero solo su copia**: bloquea,
cambia roles, genera claves temporales, traspasa y elimina entre cuatro cuentas
ficticias propias. Las cuentas reales y las copias de otros visitantes responden
404, y sus cambios nunca aparecen en el registro real. En la demo no se invita a
otras personas ni se modifica la cuenta. Hay un cupo de 300 espacios vigentes y de 10
por hora y dirección IP en producción.

La cuenta compartida anterior (`demo@taskflow.example` / `TaskFlow-demo-2026`)
sigue funcionando, ahora de solo lectura en toda la API.

## Administración

Una cuenta administradora ve el panel `#/administracion`: resumen, búsqueda de
cuentas y tableros, y registro de cambios. Puede nombrar o retirar
administradores, bloquear cuentas, generar una contraseña temporal (se muestra
una vez y obliga a cambiarla), eliminar cuentas, traspasar tableros y borrarlos.
Administrar **no** da acceso al contenido: para leer las tarjetas de un tablero
hay que ser miembro. Siempre queda al menos una cuenta administradora activa.

La primera se nombra desde el servidor, sobre una cuenta ya registrada:

```sh
npm run admin:grant -- persona@empresa.cl
npm run admin:grant -- persona@empresa.cl --quitar
```

## Plazo de atención y avisos

Cada tarjeta permite configurar un plazo de atención (SLA en la API) de 1 a 8.760 horas corridas desde su creación. No usa horario laboral ni sustituye la fecha límite del calendario. Editar la cantidad de horas recalcula el vencimiento desde la creación original; dejarla vacía retira el plazo. Solo dueños y editores pueden modificarlo.

La semana consulta `/api/operations` y muestra cumplimiento, tareas fuera de plazo y estadísticas por responsable usando únicamente los tableros accesibles para la sesión. Las alertas corresponden a tareas abiertas cuyo plazo de atención venció. Las tarjetas dicen cuánto queda o cuánto se pasó. La marca de lectura es persistente y privada por usuario y vencimiento. No se envían correos ni notificaciones del sistema operativo.

Mover una tarjeta a Hecho registra su fecha de cierre; reabrirla la elimina y un cierre posterior vuelve a evaluarse. Los cierres anteriores a esta función mantienen fecha desconocida: no se inventa cumplimiento histórico. Las alertas desaparecen cuando se cierra la tarjeta o se retira su plazo. Se actualizan con el mecanismo de consulta periódica existente, que suspende las consultas en pestañas ocultas.

## Inicio rápido

Con Docker y Docker Compose:

```sh
docker compose up --build
```

Abre [localhost:3001](http://localhost:3001) y elige **Entrar como invitado**, o
usa los usuarios de
demostración del ingreso o registra una cuenta para invitar a otras personas. Los datos de ejemplo crean
además estas cuentas, solo para ejecución local:

| Cuenta                    | Contraseña                  | Para qué                              |
| ------------------------- | --------------------------- | ------------------------------------- |
| `admin@taskflow.example`  | `TaskFlow-local-admin-2026` | Administrar cuentas y tableros.       |
| `equipo@taskflow.example` | `TaskFlow-local-owner-2026` | Dueña de los dos tableros de muestra. |
| `demo@taskflow.example`   | `TaskFlow-demo-2026`        | Consulta compartida, sin cambios.     |

Nadie puede registrarse con un correo de `taskflow.example` ni con los dos alias
de `taskflow.test`: quedan reservados para los datos ficticios.

Las invitaciones generan un enlace para copiar y compartir de forma manual al
correo indicado. El destinatario accede con ese correo y canjea el enlace una
sola vez. El enlace es válido durante siete días; el dueño ve las pendientes y
puede anularlas desde «Personas».

## Desarrollo

Node.js 24 recomendado. Copia `.env.example` a `.env`, ajusta las variables si no
usas la base local de Compose y ejecuta:

```sh
docker compose up -d db
npm ci
npm run db:generate
npm run db:migrate
npm run db:seed
npm run api:dev
```

En otra terminal, `npm run dev` y abre [localhost:5173](http://localhost:5173).
Vite pasa las llamadas de `/api` a Express en el puerto 3001 (cámbialo con la
variable `API_URL` de la terminal si usas otro `PORT`). En Docker y en
producción Express sirve el frontend compilado y la API desde el mismo origen.

Sin Docker sirve cualquier PostgreSQL 17. Si tampoco lo tienes instalado,
`embedded-postgres` lo descarga en una carpeta aparte, fuera del repositorio:

```sh
npm init -y && npm i embedded-postgres@17.6.0-beta.15
node --input-type=module -e "import P from 'embedded-postgres'; import {existsSync} from 'node:fs'; const p=new P({databaseDir:'./datos',user:'taskflow',password:'taskflow_local_only',port:5433,persistent:true,initdbFlags:['--encoding=UTF8','--locale=C']}); existsSync('./datos') || await p.initialise(); await p.start(); for(const n of ['taskflow','taskflow_test']) await p.createDatabase(n).catch(()=>{}); console.log('PostgreSQL listo en 5433'); setInterval(()=>{},1e6)"
```

## Historias de usuario

- Como usuario nuevo, puedo registrarme, crear un tablero y dar de alta tarjetas.
- Como dueño, puedo describir el objetivo, editar o eliminar el tablero,
  invitar y administrar miembros.
- Como editor, puedo agregar, editar, ordenar y mover tarjetas.
- Como lector, puedo consultar y filtrar tarjetas sin cambiar el tablero.
- Como miembro de un equipo, puedo revisar indicadores de mis tableros,
  localizar tarjetas vencidas y ver los cambios de otra sesión.
- Como cualquier cuenta, puedo cambiar mi nombre o contraseña, salir de un
  tablero ajeno y eliminar mi cuenta.
- Como administrador, puedo resolver accesos y traspasar un tablero cuyo dueño
  ya no está, sin leer su contenido.

## Modelo y decisiones

```mermaid
erDiagram
  USER ||--o{ SESSION : inicia
  USER ||--o{ MEMBERSHIP : tiene
  BOARD ||--o{ MEMBERSHIP : permite
  BOARD ||--o{ INVITATION : genera
  USER ||--o{ ADMIN_EVENT : registra
  BOARD ||--|{ COLUMN : contiene
  COLUMN ||--o{ CARD : ordena
```

`src/` contiene la app React y sus pruebas. `server/` separa Express,
autenticación, administración, demostración, reglas de tableros y consultas de La semana. `prisma/`
contiene el esquema, las migraciones y los datos de ejemplo. `tests/` ejecuta la API real contra PostgreSQL.

- **Express y Prisma.** Express permite que el control de acceso sea visible en
  cada ruta. Prisma versiona el esquema y crea consultas con parámetros.
- **Sesiones.** Bcrypt guarda contraseñas hasheadas. El JWT de acceso dura 15
  minutos y vive en memoria del cliente. El JWT de renovación se rota mediante
  cookie HttpOnly; en PostgreSQL se guarda solo su hash. Cerrar sesión elimina
  esa sesión de renovación y borra su cookie. Cada solicitud vuelve a consultar
  la cuenta: un bloqueo o cambio de contraseña rige de inmediato. Las pestañas
  se turnan para renovar y ninguna otra página puede abrir ni renovar sesiones.
- **Edición simultánea.** `PATCH` de una tarjeta cambia solo los campos que
  recibe, y el historial anota cuáles fueron.
- **Límites.** 50 tableros por dueño (5 en la demo), 500 tarjetas y 1.000
  comentarios por tablero; 20 ingresos por minuto e IP, 240 cambios y 5
  intentos de contraseña por minuto y cuenta (en la demo, también 5 claves
  temporales).
- **Orden de tarjetas.** Las escrituras relacionadas bloquean la fila del
  tablero en PostgreSQL y comprueban el rol dentro de la transacción. Esto
  serializa altas y movimientos concurrentes en el mismo tablero. Una sola
  sentencia parametrizada guarda el orden de toda la columna de destino.
- **Invitaciones.** Solo el dueño puede emitirlas. Se guarda el hash de un token
  aleatorio, no el enlace. La persona debe demostrar que recibió el enlace y
  autenticarse con el correo correspondiente. El sistema registra el correo
  declarado pero no autentica todos los correos con un proveedor externo.
- **Drag and drop.** dnd-kit habilita ratón y teclado. La ficha de tarjeta también
  permite cambiar la columna desde un selector, incluso con filtros activos.
- **Indicadores.** La API calcula los resúmenes en PostgreSQL dentro de una
  transacción de solo lectura lógica con aislamiento de lectura repetible. Los
  filtros de membresía preceden los conteos. Se define como vencida una tarjeta
  fuera de «Hecho» cuya fecha límite es anterior al día en la zona horaria del
  navegador. El avance es el porcentaje de tarjetas en «Hecho».
- **Actualización.** El navegador consulta el servidor cada ocho segundos
  mientras la pestaña está visible y al regresar a ella. En el tablero pausa
  las consultas durante un arrastre, cambio o edición y las retoma al terminar.
  La semana conserva la última lectura si falla la red.
- **Errores.** Zod valida solicitudes. La API devuelve errores JSON. Los logs
  indican duración, resultado y un identificador, sin cuerpos ni tokens.

## API

| Ruta                                                        | Acceso y uso                                                                             |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `GET /api/dashboard?tz=America%2FSantiago`                  | Autenticado. Indicadores y hasta 20 tarjetas vencidas de tableros accesibles.            |
| `GET /api/operations`, `POST /api/notifications/read`       | Autenticado. Plazos, carga por persona y alertas leídas.                                 |
| `GET /api/health`                                           | Público, legible desde otros sitios y sin credenciales. Comprueba PostgreSQL.            |
| `POST /api/auth/demo`                                       | Público. Recibe `role` (`USER` o `ADMIN`) y abre un espacio de 24 horas.                 |
| `POST /api/auth/register`, `/login`                         | Público. JSON con correo/contraseña; el registro también recibe nombre.                  |
| `POST /api/auth/refresh`, `/logout`                         | Cookie de renovación.                                                                    |
| `GET /api/boards`, `GET /api/boards/:id`                    | Miembro. Lista y detalle, respectivamente.                                               |
| `POST /api/boards`                                          | Autenticado. Creación con `title` y `objective` opcional.                                |
| `PATCH /api/boards/:id`, `DELETE /api/boards/:id`           | Dueño. Actualiza `title` y `objective` opcional, o elimina.                              |
| `POST /api/boards/:id/cards`                                | Dueño/editor. Recibe `title`, `columnId`, `description`, `priority`, `dueAt` y `labels`. |
| `PATCH /api/boards/:id/cards/:cardId`, `DELETE …/:cardId`   | Dueño/editor. Modifica o elimina una tarjeta.                                            |
| `POST /api/boards/:id/cards/:cardId/move`                   | Dueño/editor. Recibe `columnId` y `beforeId` opcional.                                   |
| `POST /api/boards/:id/invitations`                          | Dueño. Recibe `email` y `role` (`EDITOR` o `VIEWER`).                                    |
| `GET /api/boards/:id/invitations`, `DELETE …/:invitationId` | Dueño. Lista o anula las invitaciones pendientes.                                        |
| `PATCH /api/boards/:id/columns/:columnId`                   | Dueño. Cambia el límite de trabajo en curso.                                             |
| `GET /api/boards/:id/activity`, `…/cards/:cardId/activity`  | Miembro. Historial del tablero o de una tarjeta.                                         |
| `POST /api/boards/:id/cards/:cardId/comments`               | Dueño/editor. Agrega un comentario.                                                      |
| `POST /api/invitations/accept`                              | Autenticado. Recibe `token` como JSON.                                                   |
| `PATCH /api/boards/:id/members/:userId`, `DELETE …/:userId` | Dueño. Modifica rol o retira a un miembro; cada persona puede salir por su cuenta.       |
| `PATCH /api/account`, `DELETE /api/account`                 | Autenticado. Cambia el nombre o elimina la cuenta (pide la contraseña).                  |
| `POST /api/account/password`                                | Autenticado. Cambia la contraseña y cierra las otras sesiones.                           |
| `POST /api/account/demo-role`                               | Visitante de la demo. Recibe `role` y cambia de rol dentro de su copia.                  |
| `GET /api/admin/summary`, `/users`, `/boards`, `/events`    | Administrador. Consultas; en la demo, solo la propia copia.                              |
| `PATCH /api/admin/users/:id`, `DELETE …/:id`                | Administrador. Rol, bloqueo o eliminación.                                               |
| `POST /api/admin/users/:id/password`                        | Administrador. Genera una contraseña temporal.                                           |
| `PATCH /api/admin/boards/:id/owner`, `DELETE …/boards/:id`  | Administrador. Traspasa o elimina un tablero.                                            |

En rutas protegidas envía `Authorization: Bearer <accessToken>`.
Las fechas límite usan `AAAA-MM-DD` y las prioridades son `LOW`,
`MEDIUM` y `HIGH`.

## Calidad y pruebas

Para verificación local con Compose, crea la base de datos separada una vez:

```sh
docker compose exec db createdb -U taskflow taskflow_test
DATABASE_URL=postgresql://taskflow:taskflow_local_only@localhost:5433/taskflow_test npm run db:migrate
TEST_DATABASE_URL=postgresql://taskflow:taskflow_local_only@localhost:5433/taskflow_test npm test
npm run lint
npm run build
```

Jest incluye pruebas unitarias del orden de tarjetas. Jest y Supertest prueban sesiones, aislamiento, permisos, invitaciones, CRUD y
concurrencia de tarjetas contra PostgreSQL. El umbral de API es 70 % para
ramas, funciones, líneas y sentencias. React Testing Library cubre registro,
errores de acceso, filtro de tarjetas y recuperación de La semana, el límite por espacios, la portada interactiva y la guía por rol.
Los tests verifican la actualización de indicadores luego de cambios desde otra
sesión y que un lector nunca cuente tableros privados o con acceso revocado.
`tests/accounts.test.js` cubre administración, aislamiento entre copias de la demo, cuentas y carreras
entre sesiones. GitHub Actions arranca PostgreSQL y
ejecuta migración, lint, pruebas y compilación en cada push/PR.

## Despliegue de demo

La aplicación puede desplegarse como un contenedor Docker con una base PostgreSQL
administrada o existente:

1. Publica el código en tu repositorio personal y usa esta carpeta como contexto
   de compilación. Ejecuta `docker build -t taskflow .` para reproducir la imagen.
2. Crea una base PostgreSQL dedicada y un usuario con permisos para crear y
   modificar las tablas de TaskFlow. Copia la URL de conexión directa, con TLS
   habilitado si el proveedor lo requiere.
3. Configura `DATABASE_URL`, `ACCESS_TOKEN_SECRET` y `REFRESH_TOKEN_SECRET`
   en el entorno del contenedor. Los secretos deben ser distintos y tener al
   menos 32 caracteres. Usa `NODE_ENV=production`, conserva el puerto 3001 o
   define `PORT` según el proveedor y sirve la aplicación con HTTPS.
4. Si hay exactamente un proxy inverso de confianza delante de Express, define
   `TRUST_PROXY=1`. En Azure Container Apps se activa solo. La aplicación sirve frontend y API desde el mismo origen
   por defecto; omite `APP_ORIGIN` en este caso.
5. La imagen de aplicación ejecuta `prisma migrate deploy` antes de abrir el
   servidor, de modo que una revisión nueva no atiende tráfico con un esquema
   antiguo. Si tu plataforma exige separar ese paso, crea la imagen de
   migraciones con `docker build --target db-tools -t taskflow-db-tools .` y
   ejecútala una sola vez antes de actualizar el servicio.
6. Inicia la imagen de aplicación y comprueba `/api/health`. Registra un
   usuario y verifica crear y mover una tarjeta. «Entrar como invitado» funciona
   sin sembrar datos. Para la cuenta compartida anterior, ejecuta previamente `NODE_ENV=production npm run db:seed` en un
   entorno con las herramientas de Prisma o en la imagen `taskflow-db-tools`,
   pasando `DATABASE_URL` y `DEMO_OWNER_PASSWORD` (16–72 bytes).

Consulta las capturas de La semana en
[escritorio](docs/screenshots/taskflow-control.png) y
[móvil](docs/screenshots/taskflow-control-mobile.png), y del tablero en
[escritorio](docs/screenshots/taskflow-desktop.png) y
[móvil](docs/screenshots/taskflow-mobile.png), y de la
[administración](docs/screenshots/taskflow-admin.png). Para repetir el flujo visual,
registra una cuenta nueva, crea un tablero y una tarjeta, arrástrala a
**En progreso** y recarga para comprobar la persistencia.

Para una versión posterior: eventos en tiempo real, documentación OpenAPI y un buzón de
correo para automatizar el envío de invitaciones.
