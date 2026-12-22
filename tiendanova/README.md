# TiendaNova

Tienda en línea de demostración para productos de escritorio, con el panel que
usaría su dueño. Los clientes buscan, eligen variantes y siguen su pedido; el
panel maneja productos, stock, despachos, devoluciones, clientes y ventas.
**Todo es ficticio: el pago es simulado y nada se cobra ni se despacha.**

| Capa                   | Tecnología                                         |
| ---------------------- | -------------------------------------------------- |
| Aplicación             | Next.js App Router, React, TypeScript y CSS propio |
| Identidad y validación | Auth.js, bcrypt, Zod                               |
| Datos                  | PostgreSQL y Prisma                                |
| Verificación           | ESLint, TypeScript, Vitest y Playwright            |

![Portada de TiendaNova](docs/screenshots/catalogo.jpg)
![Panel del dueño](docs/screenshots/panel.jpg)

## Probarla

- **Como cliente:** crea una cuenta con datos inventados, compra con el pago
  simulado (puedes aprobarlo o rechazarlo) y usa el cupón `DEMO10`.
- **Como dueño de la tienda:** entra a `/panel-demo` y pulsa «Abrir el panel».
  No pide registro ni contraseña. Trae un producto y un pedido de práctica para
  modificar, además de clientes y pedidos de ejemplo que solo se miran.
- **Como administrador real:** solo con la cuenta que se crea al sembrar con
  `SEED_ADMIN_EMAIL` y `SEED_ADMIN_PASSWORD`. No hay credenciales públicas.

### Quién puede hacer qué

| Rol        | Ve                                                   | Modifica                             |
| ---------- | ---------------------------------------------------- | ------------------------------------ |
| `CUSTOMER` | La tienda y sus pedidos                              | Su carrito, direcciones y pedidos    |
| `DEMO`     | El panel con la tienda, los ejemplos y lo propio     | Solo los productos y pedidos propios |
| `ADMIN`    | Todo, salvo los productos privados de los visitantes | La tienda y todos los pedidos        |

Los permisos están en `src/lib/access.ts` y se aplican en cada consulta y en cada
acción del servidor; el rol se lee de la base, no de la sesión. Las cuentas que
abre `/panel-demo` se borran a los 7 días, con todo lo que crearon.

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

- **El stock tiene un solo camino.** Ventas, cancelaciones, devoluciones y
  ajustes pasan por `moveStock`, que condiciona el `UPDATE` a que queden unidades
  y anota el movimiento. Editar la ficha de un producto no toca su stock, así que
  no puede pisar una venta que ocurrió mientras se editaba.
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

Más detalles en [arquitectura y rutas](docs/arquitectura.md). Fotos de Unsplash:
[licencia](https://unsplash.com/license) y [fuentes](docs/imagenes.md).
