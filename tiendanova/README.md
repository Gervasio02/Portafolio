# TiendaNova

Tienda en línea de demostración para productos de escritorio. Resuelve la duda de
quien compra a distancia, «¿esto cabe en mi mesa?»: la portada es una mesa a
escala donde se prueban las piezas antes de comprarlas. Al otro lado del mesón,
la trastienda le muestra al dueño qué despachar, qué se acaba y qué devoluciones
esperan respuesta.
**Todo es ficticio: el pago es simulado y nada se cobra ni se despacha.**

| Capa                   | Tecnología                                         |
| ---------------------- | -------------------------------------------------- |
| Aplicación             | Next.js App Router, React, TypeScript y CSS propio |
| Identidad y validación | Auth.js, bcrypt, Zod                               |
| Datos                  | PostgreSQL y Prisma                                |
| Verificación           | ESLint, TypeScript, Vitest y Playwright            |

![Mesa a escala en la portada de TiendaNova](docs/screenshots/catalogo.jpg)
![Trastienda del dueño](docs/screenshots/panel.jpg)

## Probarla

En `/entrar` hay dos usuarios listos, con un botón para entrar sin escribir nada:

| Rol                | Usuario                   | Clave              | Qué probar                                             |
| ------------------ | ------------------------- | ------------------ | ------------------------------------------------------ |
| Dueño de la tienda | `dueno@tiendanova.test`   | `Dueno.Demo2026`   | Despachar, responder una devolución y reponer stock    |
| Cliente            | `cliente@tiendanova.test` | `Cliente.Demo2026` | Armar la mesa, comprar con `DEMO10` y seguir el pedido |

Son alias públicos, no cuentas compartidas: cada ingreso crea una cuenta temporal
privada con ese rol y nadie puede registrarse con esos correos. La franja
amarilla muestra el rol, trae la guía y permite cambiar de uno a otro
sin perder lo hecho: un pedido comprado como cliente se despacha como dueño.
Cada ingreso con un alias abre una cuenta nueva; al cerrar sesión, la anterior ya
no se puede recuperar.

- **Con cuenta propia:** regístrate con datos inventados. Desde `/panel-demo`
  puedes agregarle el panel del dueño.
- **Como administrador real:** solo con la cuenta que se crea al sembrar con
  `SEED_ADMIN_EMAIL` y `SEED_ADMIN_PASSWORD`. No hay credenciales públicas.

### Armar la mesa

- Se elige el largo (100, 120 o 140 cm, siempre con 60 cm de fondo) y la cubierta.
- Las piezas se arrastran, se mueven con botones o con el teclado: flechas para
  1 cm, con Mayúsculas 10 cm, `G` para girar y `Suprimir` para quitar.
- La hoja del lado dice qué choca, cuánto se ocupa, el hueco más ancho y el total.
- La mesa queda guardada en el navegador. «Pasar al carrito» completa lo que falta
  y no duplica lo que ya estaba.

### Guía

Cada rol tiene cinco pasos sobre la tienda real. Un paso avanza cuando la acción
ocurre, no al pulsar «siguiente»; el último del dueño, que es solo mirar, se marca
con «Ya lo hice». Se puede saltar, cerrar, retomar y repetir desde la franja.
Para que el dueño siempre tenga trabajo, su cuenta parte con un pedido pagado, una
devolución solicitada y una lámpara con poco stock, todos privados.

### Quién puede hacer qué

| Rol        | Ve                                                   | Modifica                             |
| ---------- | ---------------------------------------------------- | ------------------------------------ |
| `CUSTOMER` | La tienda y sus pedidos                              | Su carrito, direcciones y pedidos    |
| `DEMO`     | El panel con la tienda, los ejemplos y lo propio     | Solo los productos y pedidos propios |
| `ADMIN`    | Todo, salvo los productos privados de los visitantes | La tienda y todos los pedidos        |

Los permisos están en `src/lib/access.ts` y se aplican en cada consulta y en cada
acción del servidor; el rol se lee de la base, no de la sesión. Las cuentas que
abren los usuarios de demostración y `/panel-demo` dejan de servir a los 2 días y luego se borran con todo lo que crearon. Hay hasta
500 vigentes a la vez y 30 ingresos diarios (15 por hora) por conexión.

## Ejecutar en el PC

Requiere Docker con Compose, o Node 24, npm y PostgreSQL 16 o superior.

### Docker Compose

1. Copia `.env.example` a `.env`.
2. Asigna a `AUTH_SECRET` el resultado de
   `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`.
3. Si quieres una cuenta de administración, configura `SEED_ADMIN_EMAIL` y
   `SEED_ADMIN_PASSWORD` con valores de prueba propios.
4. Ejecuta `docker compose up --build` y abre <http://localhost:3000>.
   PostgreSQL queda en el puerto local 5435.

Compose crea la base, aplica las migraciones y siembra el catálogo. El volumen
conserva los datos; `docker compose down` detiene todo.

### Node y PostgreSQL existentes

1. Crea una base PostgreSQL vacía.
2. Configura `DATABASE_URL`, `DIRECT_URL` y `AUTH_SECRET` en `.env`.
3. Desde la carpeta `tiendanova`:

```sh
npm ci
npx prisma generate
npm run db:migrate
npm run db:seed
npm run dev
```

Para usar otro puerto, define `PORT`. Para probar la versión de producción, usa
`npm run build` y `npm start`.

## Migraciones

`202612210001_demo_role` y `202612210002_store_panel` solo agregan: el rol
`DEMO`, columnas con valor por defecto y dos tablas de historial (`OrderEvent` y
`StockMovement`). No borran ni reescriben datos, y la versión anterior de la app
sigue funcionando sobre el esquema nuevo. El contenedor las aplica al arrancar.
Los pedidos antiguos reciben la fecha de compra y de devolución; las de envío y
entrega no existían y se muestran como «Sin fecha registrada».

Los clientes y pedidos de ejemplo no vienen en la siembra: se crean la primera
vez que alguien abre el panel y sus fechas avanzan solas.

## Pruebas

Usa una base dedicada con nombre terminado en `_test`. Exporta su conexión como
`DATABASE_URL` y `DIRECT_URL`, un `AUTH_SECRET` de prueba y, para cubrir también
a la administradora, `SEED_ADMIN_EMAIL` y `SEED_ADMIN_PASSWORD`.

```sh
npm run db:migrate
npm run db:seed
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

- `npm test` corre las unitarias y las de integración. Sin una base `_test`, las
  de integración se omiten y la cobertura no alcanza el mínimo.
- Las e2e incluyen la mesa con teclado a 320 px, el arrastre y las dos guías
  completas.
- `npm run test:e2e` levanta la app en `PORT` (3000 si no se define). Con
  `BASE_URL` usa una que ya esté corriendo.
- `CHROMIUM_PATH` indica un Chromium instalado y `CAPTURE_TN_SCREENSHOTS=1`
  regenera las capturas de `docs/screenshots`.
- El límite de registros es de 20 por hora y por IP, y vive en memoria: si
  repites muchas veces las e2e sobre el mismo servidor, reinícialo.

## Despliegue

La etapa `web` del `Dockerfile` aplica `prisma migrate deploy` antes de iniciar
Next.js. Necesita `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET` y
`AUTH_TRUST_HOST=true`. La etapa `setup` siembra el catálogo sin sobrescribir
stock ni cambios del panel.

`GET /health` responde 200, o 503 si la base no contesta. Es la única ruta con
`Access-Control-Allow-Origin: *`, para que el portafolio lea su estado; no
entrega ningún detalle interno.

## Decisiones técnicas

- **Las medidas viven en el código.** `src/lib/pieces.ts` guarda el tamaño y el
  dibujo de los productos de ejemplo, así no hizo falta otra migración. Lo que crea
  el dueño se vende igual, con un dibujo por tipo, pero no se puede poner en la mesa.
- **Dibujos propios en vez de fotos.** Cada pieza es un SVG hecho a escala, visto
  desde arriba y de frente (`src/components/piece.tsx`). La base conserva las rutas
  `/products/*.jpg` solo como clave del dibujo; esos archivos ya no existen.
- **El stock tiene un solo camino.** Ventas, cancelaciones, devoluciones y
  ajustes pasan por `moveStock`, que condiciona el `UPDATE` a que queden unidades
  y anota el movimiento. Editar la ficha de un producto no toca su stock, así que
  no puede pisar una venta que ocurrió mientras se editaba.
- **La demo no gasta el stock de todos.** Las compras de cuentas temporales exigen
  que haya unidades, pero no descuentan las de la tienda. Cada línea guarda si
  descontó (`tookStock`), y una cancelación o devolución repone solo eso.
- **La compra es una transacción.** Bloquea el carrito, recalcula los precios,
  descuenta en un orden fijo y guarda una copia del precio y la dirección. Si el
  total cambió desde que el cliente lo vio, avisa en vez de cobrar otro monto.
  Repetir la misma compra devuelve el pedido ya creado.
- **Cada cambio de estado indica el estado que esperaba encontrar.** Dos
  despachos simultáneos, o una cancelación contra un despacho, no se pisan.
- **Una demo pública sin daños.** Los productos de un visitante son privados y el
  catálogo se repone una vez al día.
- **Límites y cabeceras.** Hay tope de intentos para entrar, registrarse, abrir
  demos y comprar. La política de contenido usa un nonce por solicitud.

Más detalles en [arquitectura y rutas](docs/arquitectura.md).
