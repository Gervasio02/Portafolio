# Rentacar

Catálogo chileno de arriendo y venta de vehículos: el cliente cotiza, confirma, paga y descarga su comprobante; la empresa administra publicaciones, pedidos, entregas, flota y soporte desde un solo portal.

Proyecto de portafolio de Gervasio Torres. Se diseñó, programó y publicó en un servidor propio en diciembre de 2026. Esta versión muestra la misma interfaz con autos, precios, personas y cuentas de ejemplo.

## Probar la muestra

En línea: <https://flota-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io>. La carpeta, la app de Azure y la dirección conservan el nombre `flota`, de la app que Rentacar reemplaza, para no romper enlaces.

En su equipo requiere Node.js 24. Desde la raíz del repositorio:

```
cd flota
npm ci
npm run demo      # http://localhost:3103
```

| Cuenta | Usuario | Contraseña | Guía paso a paso |
| --- | --- | --- | --- |
| Administración | `administrador` | `Admin-Rentacar-2026` | Revisar una cotización, entregar un auto y recibir otro |
| Cliente con un arriendo en curso | `cliente` | `Cliente-Rentacar-2026` | Seguir el arriendo, pagar la cotización vigente y ver el comprobante |
| Cliente recién registrado | `cliente.nuevo` | `Nuevo-Rentacar-2026` | Cotizar, confirmar desde el correo, pagar y ver el comprobante |

También se levanta con todo el portafolio, en <http://localhost:4107>, con `node scripts/local/levantar.mjs --fondo` desde la raíz.

Las claves son públicas a propósito y solo existen en la muestra.

- Cada visitante que entra, cotiza o cambia algo recibe **una copia propia en memoria**. Nadie ve lo que hace otra persona.
- La copia se borra con «Reiniciar la muestra», tras 45 minutos sin uso o al reiniciar el servidor. En Azure también se pierde antes si la muestra se apaga por falta de visitas.
- Los pagos son simulados y los correos no salen: se leen desde el botón «Muestra», en la franja superior.
- La **Guía** se ofrece al entrar y se abre desde la misma franja. Cada paso avanza cuando la persona hace la acción; el progreso queda en el navegador.
- Las tarifas son referenciales. Los modelos, años y precios son de ejemplo. Las imágenes del catálogo son ilustraciones generadas y se marcan como referenciales.

## Tecnologías

Node.js 24 sin framework, SQLite (`node:sqlite`), HTML, CSS y JavaScript propios, Three.js en la portada, Nodemailer y Docker. La aplicación completa incluye además integraciones con Mercado Pago, Flow, SMTP y Cloudflare Turnstile, que la muestra no usa. Mercado Pago y Flow no se llegaron a validar con cobros reales.

## Estructura

- `server.js`: rutas, permisos y reglas de flota.
- `src/`: datos, autenticación, catálogo, cotizaciones, pagos, correo y soporte.
- `src/demo.js` y `src/demo-datos.js`: copias privadas y datos ficticios. Solo se activan con `RENTACAR_DEMO=1`.
- `public/js/demo.js`, `public/js/guia.js` y `public/demo.css`: franja, cuentas y guía de la muestra. El servidor solo los agrega con `RENTACAR_DEMO=1`.
- `public/js/papeles.js` y `public/papeles.css`: cotización, comprobante, acta de entrega y acta de devolución, compartidos por la cuenta del cliente y el panel.
- `public/`: portada, acceso, catálogo, cuenta del cliente y portal de administración.
- `src/portada3d.mjs`, `src/luz.mjs` y `src/temporada/`: escenas 3D y temas de temporada (se empaquetan con `scripts/construir-*.mjs`).
- `tests/`: `npm test`.

## Publicación

[`.github/workflows/flota.yml`](../.github/workflows/flota.yml) corre las pruebas, construye la imagen y, al llegar a `main`, publica la muestra en Azure Container Apps (`flota-gervasio-std`, puerto 3000, salud en `/salud`).

- `RENTACAR_DEMO=1` activa la muestra. La define el flujo, no la imagen: sin ella el contenedor arranca como aplicación completa y exige su configuración. No usa base en disco ni secretos.
- `APP_URL` es la dirección pública https exacta: si no coincide, el servidor rechaza los formularios.
- `TRUST_PROXY=1` es necesaria detrás del proxy de Azure para aplicar los límites por visitante.
- Una sola réplica y al menos 512 MB, porque las copias de los visitantes viven en memoria.

## Aplicación completa

`npm start` la abre en http://localhost:3000 con una base SQLite vacía. Copie `.env.example` como `.env`, complete `ADMIN_NAME` y ejecute `npm run admin:crear`: la consola entrega un enlace privado para elegir la contraseña. Los controles de acceso están en [SEGURIDAD.md](SEGURIDAD.md).

## Tema y paleta

El portal usa por defecto la preferencia del sistema. El selector de tema permite elegir Claro u Oscuro y conserva la elección entre la portada, el acceso y el panel, en el mismo navegador.

| Uso | Claro | Oscuro |
| --- | --- | --- |
| Hoja | Marfil `#FDFAF2` | Tinta clara `#211F1A` |
| Texto y acción principal | Tinta `#1D1A16` | Marfil `#F6F0E3` |
| Acento | Bronce `#7A541E` | Bronce claro `#E5C893` |
| Lengüetas de carpeta | Cartón `#E4D7BD` | Cartón oscuro `#3A3427` |

La interfaz se ordena como los papeles de un arriendo. Los títulos usan Playfair Display y los textos, Libre Franklin; ambas letras se sirven desde `public/fuentes/` con su licencia OFL. Los colores y las piezas comunes están en `public/papeles.css`; los del panel, en `public/portal-admin.css`. Los temas de temporada (`public/temporadas.css`) cambian el ambiente, no la estructura.

Las fechas se muestran en español y se intercambian internamente con formato AAAA-MM-DD. El selector nativo sigue el idioma del navegador y del sistema operativo, por lo que conviene usar Español (Chile). Los importes se expresan en pesos chilenos enteros y los odómetros en kilómetros enteros. El RUT de conductor, cuando se registra, se verifica y se formatea.

La plantilla de importación CSV contiene solamente encabezados. Use CSV UTF-8. Una patente existente actualiza sus datos y las celdas vacías se omiten. Las filas rechazadas no se guardan. Archive un vehículo cambiándolo a **Inactivo** para conservar su historial.
