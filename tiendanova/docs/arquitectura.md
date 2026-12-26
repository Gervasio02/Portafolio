# Arquitectura de TiendaNova

## Alcance y actores

- Visitante: prueba piezas a escala en una mesa de su medida, busca en un catálogo de accesorios de escritorio, filtra, cambia de página y guarda una selección en su navegador.
- Cliente: crea una cuenta con credenciales, mantiene un carrito en PostgreSQL, al que se suma solo lo elegido antes de entrar, guarda direcciones, sigue sus pedidos y puede eliminar su cuenta.
- Visitante del panel (rol `DEMO`): recorre el panel con datos de ejemplo y modifica únicamente lo que él mismo crea.
- Administrador: publica, actualiza o archiva productos, controla inventario, avanza estados de entrega y revisa ventas de prueba.

### Historias y criterios

| Historia                        | Criterio de aceptación                                                                                                     |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Buscar una pieza de escritorio  | El HTML del servidor contiene los productos de la página y aplica búsqueda, rango de precio, categoría y orden.            |
| Saber si cabe                   | La mesa mide lo elegido, avisa si dos piezas chocan y dice el hueco libre. Funciona con teclado y en 320 px.               |
| Continuar una compra            | Una recarga mantiene el carrito. Al entrar, la selección local se suma a la cuenta.                                        |
| Pagar un pedido de prueba       | El carrito de cuenta requiere una dirección propia. Una aprobación produce un pedido. Un rechazo conserva carrito y stock. |
| Comprar la última unidad        | Si dos usuarios intentan comprarla al mismo tiempo, solo uno consigue el pedido.                                           |
| Revisar pedidos                 | Cada cliente ve únicamente sus propios pedidos y el estado actual.                                                         |
| Administrar catálogo y entregas | ADMIN modifica la tienda; DEMO solo lo propio. Cada acción lo comprueba en el servidor. Archivar conserva el historial.    |

## Datos

```mermaid
erDiagram
  USER ||--o{ ADDRESS : guarda
  USER ||--o{ CART_ITEM : selecciona
  PRODUCT ||--o{ CART_ITEM : figura_en
  USER ||--o{ ORDER : compra
  ORDER ||--|{ ORDER_ITEM : contiene
  PRODUCT ||--o{ ORDER_ITEM : referencia
  PRODUCT ||--o{ PRODUCT_VARIANT : ofrece
  ORDER ||--o{ ORDER_EVENT : registra
  ORDER ||--o| RETURN_REQUEST : puede_tener
  PRODUCT ||--o{ STOCK_MOVEMENT : registra
  USER |o--o{ PRODUCT : prueba_en_privado
```

Los precios y totales son enteros CLP. Cada pedido guarda el nombre, precio y dirección del momento de compra. El identificador de idempotencia es único por usuario. El esquema PostgreSQL impone stock no negativo, cantidades válidas y claves foráneas.

## Rutas

| Ruta                                     | Método              | Alcance                                                                             |
| ---------------------------------------- | ------------------- | ----------------------------------------------------------------------------------- |
| `/`                                      | GET                 | Mesa a escala y catálogo SSR. Query: `q`, `category`, `min`, `max`, `sort`, `page`. |
| `/catalogo/[slug]`                       | GET                 | Ficha con medidas y dibujos de arriba y de frente, a escala.                        |
| `/entrar`, `/registro`                   | GET / acciones POST | Cuenta por correo y contraseña, y usuarios de demostración por rol.                 |
| `/carrito`                               | GET / acciones POST | Cantidades, suma lo elegido como visitante, checkout simulado.                      |
| `/cuenta`, `/cuenta/pedidos/[id]`        | GET / acciones POST | Historial propio y direcciones.                                                     |
| `/panel-demo`                            | GET / acción POST   | Abre el panel de demostración con una cuenta temporal.                              |
| `/admin`                                 | GET                 | Por despachar, stock bajo, devoluciones y, después, las ventas.                     |
| `/admin/pedidos`, `/admin/pedidos/[id]`  | GET / acciones POST | Búsqueda, despacho con seguimiento, entrega y cancelación.                          |
| `/admin/pedidos/exportar`                | GET                 | Los pedidos visibles en CSV.                                                        |
| `/admin/productos`, `/nuevo`, `/[id]`    | GET / acciones POST | Ficha, variantes, ajustes de stock y sus movimientos.                               |
| `/admin/clientes`, `/admin/devoluciones` | GET / acciones POST | Clientes con su historial y solicitudes por resolver.                               |
| `/api/auth/[...nextauth]`                | GET / POST          | Sesiones y autenticación con Auth.js.                                               |
| `/api/products/[id]/availability`        | GET                 | Stock visible de una ficha, actualizado cada 20 segundos.                           |
| `/health`                                | GET                 | Comprobación de PostgreSQL sin detalles de la conexión.                             |

Las operaciones de escritura son acciones del servidor de Next.js. Las llamadas revalidan identidad y rol. No se trata el estado del navegador como autoridad para pagos, cantidades o precios.

## Flujo de compra

1. Validar petición, usuario, dirección y clave de idempotencia.
2. Dentro de la transacción, bloquear el carrito de esa cuenta, buscar un pedido previo y volver a leer sus líneas.
3. Comparar el subtotal con el que vio el cliente y descontar stock con una condición `stock >= quantity`. Los productos se bloquean en el mismo orden para reducir interbloqueos.
4. Guardar pedido, sus líneas y la copia de la dirección, y vaciar el carrito. Si una línea no tiene stock, se revierte todo.
5. Registrar el evento «pagado» y los movimientos de stock. No se conecta a un proveedor de pagos o correo.

## Mesa y guía

- La mesa se calcula en centímetros en `desk.ts`, sin tocar la página, y se guarda en `localStorage` (`tiendanova.mesa.v1`).
- Los pasos de la guía están en `guide.ts`. La página pone `data-guia` en el control que toca usar y `data-hecho` cuando la acción ocurrió; la guía solo lee esas marcas, no cambia datos ni permisos.
- El avance se guarda por cuenta en `tiendanova.guia.v1`: otra cuenta temporal parte de cero.

## Estructura

- `src/app/`: páginas, acciones servidor, estilos y rutas técnicas.
- `src/components/`: mesa (`desk-builder.tsx`), dibujos (`piece.tsx`), guía (`guide.tsx`), formularios, carrito de invitado y gráfico.
- `src/lib/`: medidas (`pieces.ts`), cálculo de la mesa (`desk.ts`), pasos de la guía (`guide.ts`), permisos (`access.ts`), compra y stock (`commerce.ts`), datos de ejemplo (`samples.ts`), límites, ventas y validación.
- `prisma/`: modelo, migración SQL e inicialización idempotente.
- `tests/`: unidades, integración con PostgreSQL y navegación E2E.
- `.github/workflows/ci.yml`: verificación al actualizar el repositorio.
