# BodegaNet

Control de inventario y kardex para empresas con varias bodegas, hecho en
.NET 10 con ASP.NET Core. Registra entradas con costo, salidas, ajustes por
conteo y transferencias entre bodegas; lleva el kardex de cada producto en cada
bodega con **costo promedio ponderado**, avisa cuando un producto baja de su
stock mínimo y exporta el kardex a CSV. Todos los datos son ficticios.

Demo: <https://bodeganet-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/>
(elige uno de los tres usuarios de demostración). Cada visitante recibe **una copia privada** de
los datos de ejemplo: puede administrar, equivocarse y empezar de nuevo sin que
nadie más lo vea. La copia se borra tras dos horas sin uso o cuando la app se
apaga.

La página de acceso (`/Login`) funciona como portada: propone contar los cascos de
un rack y compararlos con una planilla desactualizada, y luego muestra los tres
usuarios de demostración. Las cifras del ejemplo son las de `SEG-002` en los datos
de la demo; una prueba avisa si dejan de coincidir.

## La interfaz

La app se ve como un rack industrial: montantes azules, vigas naranjas, piso de
hormigón y etiquetas blancas. El rojo indica lo que falta; el amarillo, la guía y el foco.

- **Inicio** dibuja cada bodega como un pasillo y cada producto como un nivel. Diez
  cajas equivalen al stock mínimo y las punteadas son lo que falta. La cifra exacta
  va en la viga, y `/?vista=tabla` muestra lo mismo en una tabla.
- **Recibir, entregar, mover y corregir conteo** se llenan como una hoja de bodega y
  muestran cómo queda el saldo antes de guardar.
- **Kardex** es la tarjeta clásica: entradas, salidas y saldo, con cantidad, costo y total.
- Las etiquetas llevan el SKU en **Code 39**, generado en `Ayudas/Dibujo.cs`. Si el SKU
  tiene caracteres que ese código no admite, la etiqueta va sin barras.
- Sin JavaScript se puede usar todo, salvo la guía paso a paso y el cálculo previo del saldo.

### Guía por rol

En la demo, cada rol tiene una faena guiada de 4 o 5 pasos que avanza al hacer la acción
de verdad. Se ofrece al entrar y se puede saltar, cerrar, retomar y repetir desde el
botón «Guía». El avance queda en el navegador (`localStorage`), separado por copia y rol.

- Los pasos están en `Servicios/PerfilesDemo.cs`: qué hacer, por qué importa y qué
  controles señalar.
- `wwwroot/js/guia.js` los muestra. Tras guardar, el servidor confirma la faena una
  sola vez en `data-hecho`; una operación rechazada no hace avanzar la guía.
- En modo `empresa` no aparece.

## Stack

- ASP.NET Core 10 con **Razor Pages** (HTML renderizado en el servidor, sin
  frameworks JS ni CDN) y **minimal APIs** documentadas con OpenAPI
  (`/openapi/v1.json`).
- **Entity Framework Core 10** con migraciones para dos proveedores:
  PostgreSQL (Npgsql) y SQLite.
- Autenticación por cookie con roles, antiforgery en todos los formularios,
  cabeceras de seguridad (CSP solo con recursos propios), límite de intentos de
  acceso y contraseñas con `PasswordHasher` (PBKDF2). La sesión se comprueba en
  cada solicitud: si cambian el rol, la clave o el estado de una cuenta, deja de
  servir de inmediato.
- **xUnit** con pruebas unitarias del dominio y pruebas de integración con
  `WebApplicationFactory`. CI las corre dos veces: con SQLite y con PostgreSQL.

## Reglas de negocio (lo difícil)

- **Stock nunca negativo, aunque lleguen dos salidas a la vez.** Cada saldo
  (`Existencia`) tiene un token de concurrencia (`Version`). La operación lee
  el saldo, valida y escribe dentro de una transacción; el `UPDATE` solo se
  aplica si la versión no cambió. Si otra operación ganó la carrera, EF lanza
  `DbUpdateConcurrencyException`, se descarta todo y se reintenta con el saldo
  fresco (hasta 8 veces). Además, la tabla tiene un `CHECK ("Cantidad" >= 0)`
  como última barrera. Las pruebas lanzan 10 salidas simultáneas de 3 unidades
  sobre un saldo de 10 y comprueban que pasan exactamente tres y el saldo final
  es 1.
- **Costo promedio ponderado.** Cada entrada recalcula
  `(saldo × promedio + cantidad × costo) / (saldo + cantidad)`; las salidas se
  valorizan al promedio vigente y no lo cambian. Cada línea del kardex guarda el
  saldo, el promedio y el saldo valorizado que quedaron, así el kardex se lee tal
  como ocurrió.
- **Transferencias atómicas.** La salida del origen y la entrada al destino se
  guardan en la misma transacción y comparten un `TransferenciaId`; el destino
  recibe el costo promedio del origen. Si falta stock, no queda rastro en
  ninguna bodega.
- **Conteo físico** con motivo obligatorio: se escribe cuánto hay y la app
  calcula la diferencia. Si el saldo cambió mientras se contaba, no guarda y
  muestra el nuevo. Un sobrante entra al promedio vigente (o al último costo
  conocido si la bodega estaba en cero).
- **Un doble clic no duplica.** Cada formulario lleva un `OperacionId` único; si
  llega dos veces, el movimiento se registra una sola.
- **El catálogo no contradice el historial.** No se desactiva un producto ni se
  cierra una bodega con stock, ni se cambia la unidad de un producto que ya tiene
  movimientos.
- **Siempre queda un administrador.** Nadie puede quitarse su propio rol ni
  desactivarse, y el último administrador activo no se puede degradar.
- **CSV seguro para Excel**: separado por punto y coma, con BOM UTF-8, coma
  decimal y celdas que empiezan con `=`, `+`, `-` o `@` neutralizadas.
- SQLite guarda los `decimal` como texto, así que los montos se suman en
  memoria y no en SQL, para no perder exactitud.

## Cuentas de demo (ficticias)

| Rol | Correo | Clave | Puede |
| --- | --- | --- | --- |
| Administrador | `admin@bodeganet.test` | `Admin.Demo2026` | Todo: usuarios y roles, bodegas, productos, registro de actividad y movimientos |
| Bodeguero | `bodega@bodeganet.test` | `Bodega.Demo2026` | Registrar movimientos y consultar |
| Consulta | `consulta@bodeganet.test` | `Consulta.Demo2026` | Solo consultar y exportar |

En modo `demo`, `/Login` muestra los tres con su clave y un botón para entrar sin
escribirla. Ya adentro, la barra superior permite cambiar de perfil sin perder lo
hecho, empezar de nuevo y abrir la guía del rol.

- Las claves son públicas a propósito: siempre abren una copia privada, nunca una
  cuenta compartida.
- Cada botón abre exactamente el rol que dice. Si dentro de tu copia cambias el rol
  de un usuario o lo desactivas, su botón lo avisa en vez de entrar con otro rol.
- En modo `empresa` esas cuentas no se muestran y quedan desactivadas. No hay un modo
  en que las claves públicas abran la base principal.

## Administración

En `/Administracion`, solo para el rol Administrador (se verifica en el servidor,
no solo en el menú):

- **Usuarios y roles**: crear cuentas, cambiar nombre y rol, quitar el acceso y
  asignar una clave nueva.
- **Bodegas**: crear, editar y cerrar.
- **Productos**: crear, editar y desactivar.
- **Registro de actividad**: quién entró, qué movió y qué cambió, con filtros y
  exportación a CSV. No se puede editar desde la app.

Cada persona cambia su propia clave en `/Cuenta`.

## Ejecutar en el computador

Requiere el SDK de .NET 10.

```bash
cd bodeganet
dotnet run --project src/BodegaNet
# http://localhost:5080
```

Si el puerto está ocupado: `dotnet run --project src/BodegaNet --urls http://localhost:4106`.

Sin variables de entorno usa SQLite en `src/BodegaNet/bin/.../datos/bodeganet.db`,
aplica las migraciones al arrancar y guarda las copias de los visitantes en
`espacios/`, junto a ese archivo.

Con Docker y PostgreSQL:

```bash
cd bodeganet
cp .env.example .env   # cambia POSTGRES_PASSWORD
docker compose up --build
# http://localhost:8080
```

### Modos

| `BODEGANET_MODO` | Para qué | Datos |
| --- | --- | --- |
| `demo` (predeterminado) | La demo pública | Una copia SQLite privada por visitante (hasta 150 a la vez). La base principal no recibe datos de ejemplo. |
| `empresa` | Uso real | Base principal, vacía al comenzar. Sin invitado ni cuentas de demo. Exige un administrador inicial. |

Para usarla de verdad, con PostgreSQL:

```bash
BODEGANET_MODO=empresa
DATABASE_URL=postgres://...
BODEGANET_ADMIN_CORREO=persona@empresa.cl
BODEGANET_ADMIN_CLAVE=...   # al menos 10 caracteres; cámbiala en /Cuenta al entrar
```

La clave inicial solo se usa si esa cuenta no existe: reiniciar no la repone.

### Variables de entorno

| Variable | Uso |
| --- | --- |
| `DATABASE_URL` | PostgreSQL en formato `postgres://usuario:clave@host:5432/base?sslmode=require` o como cadena de Npgsql. Si existe, se usa PostgreSQL. |
| `ConnectionStrings__Default` | Alternativa a `DATABASE_URL` (cadena de Npgsql). |
| `SQLITE_RUTA` | Ruta del archivo SQLite cuando no hay PostgreSQL. En el contenedor: `/datos/bodeganet.db`. |
| `BODEGANET_MODO` | `demo` o `empresa`. Un valor desconocido impide arrancar. |
| `BODEGANET_ADMIN_CORREO`, `BODEGANET_ADMIN_CLAVE` | Primer administrador del modo `empresa`. |
| `BODEGANET_LIMITE_ACCESO` | Ingresos, cambios de perfil, copias nuevas y cambios de clave por dirección IP, en total, cada cinco minutos (30; `0` lo desactiva). |
| `ASPNETCORE_FORWARDEDHEADERS_ENABLED` | `true` en la imagen: detrás del proxy de Azure la IP y el HTTPS llegan en cabeceras. Desactívala si expones el contenedor sin proxy. |
| `ASPNETCORE_HTTP_PORTS` | Puerto HTTP. El contenedor escucha en `8080`. |

### Puertos

- `dotnet run`: `http://localhost:5080`.
- Contenedor y `docker compose`: `8080`.
- Salud: `GET /health` responde 200 con la cabecera
  `Cross-Origin-Resource-Policy: cross-origin` y `Access-Control-Allow-Origin: *`
  (el portal la consulta para despertar la app y lee su código de estado). Es la
  única ruta con CORS y no admite credenciales.

## Migraciones

Hay un contexto por proveedor (`BodegaSqliteContext` y `BodegaPostgresContext`,
ambos heredan el modelo de `BodegaDbContext`) y cada uno tiene sus migraciones
en `src/BodegaNet/Datos/Migraciones/`. La app las aplica sola al arrancar. Para
agregar una migración después de cambiar el modelo:

```bash
dotnet tool install --global dotnet-ef
cd bodeganet
dotnet ef migrations add NombreDelCambio --project src/BodegaNet --context BodegaSqliteContext --output-dir Datos/Migraciones/Sqlite
dotnet ef migrations add NombreDelCambio --project src/BodegaNet --context BodegaPostgresContext --output-dir Datos/Migraciones/Postgres
```

## Pruebas

```bash
cd bodeganet
dotnet test BodegaNet.sln
# Con PostgreSQL (crea una base temporal por prueba):
BODEGANET_PRUEBAS_POSTGRES="Host=localhost;Username=bodeganet;Password=...;Database=bodeganet" dotnet test BodegaNet.sln
dotnet format BodegaNet.sln --verify-no-changes
```

## API

La referencia de integración se mantiene en este repositorio. Si ejecutas
BodegaNet localmente con el entorno `Development`, el documento OpenAPI está
en `/openapi/v1.json`. El despliegue público conserva las rutas de integración
descritas a continuación y presenta una interfaz enfocada en el uso de bodega.

La API usa la misma cookie que la interfaz; primero inicia sesión con
`POST /api/sesion` (`{"correo": "...", "clave": "..."}`). Sin sesión responde
401 y sin permiso, 403. Los errores de negocio responden `application/problem+json`
con el detalle en español (409 si falta stock). Tras demasiados intentos de
acceso responde 429, y rechaza escrituras que el navegador envíe desde otro sitio.

Los `POST` de movimientos aceptan un `operacionId` opcional (UUID). Si repites la
solicitud con el mismo valor, por ejemplo tras un corte de red, el movimiento no
se registra dos veces: la segunda responde 409 «Operación repetida».

| Método | Ruta | Rol |
| --- | --- | --- |
| `GET` | `/api/resumen`, `/api/productos`, `/api/bodegas`, `/api/existencias?bodegaId=`, `/api/alertas` | Cualquiera con sesión |
| `GET` | `/api/kardex?productoId=&bodegaId=` y `/api/kardex.csv?...` | Cualquiera con sesión |
| `POST` | `/api/productos` | Administrador |
| `POST` | `/api/movimientos/entrada`, `/api/movimientos/salida`, `/api/movimientos/ajuste`, `/api/movimientos/transferencia` | Administrador o Bodeguero |

Los formularios de movimiento muestran las unidades
disponibles al seleccionar un producto y una bodega. La página «Kardex» conserva la
exportación a CSV.

## Despliegue

`.github/workflows/bodeganet.yml` prueba la solución en cada push y PR. En
`main` publica la imagen en Azure Container Registry y crea una revisión de la
Container App `bodeganet-gervasio-std` con `scripts/azure-desplegar-app.sh`
(escala a cero sin tráfico). La demo no necesita una base externa. Para un uso real
con datos que sobrevivan a los reinicios (modo `empresa`), Gervasio puede crear el secreto `BODEGANET_DATABASE_URL` en GitHub (Settings →
Secrets and variables → Actions) con la URL de un PostgreSQL. Si existe, el flujo
lo guarda como secreto de la Container App y la app lo recibe como `DATABASE_URL`.
