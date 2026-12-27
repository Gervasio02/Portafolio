# Laboratorios

Tres herramientas pequeñas con datos ficticios, más los servicios que usa la portada (contacto, mediciones, visitas y panel).

**DataLab: ordenar una planilla.** Muestra la planilla como llegó y como queda, lado a lado (en el teléfono, en dos pestañas), con cada celda pintada y explicada. Sirve cuando las ventas o el inventario llegan en planillas distintas, con filas repetidas y celdas vacías. Recibe CSV (UTF-8 o Windows-1252; separado por coma, punto y coma, tabulador o barra) y XLSX sin fórmulas, hasta 5 MB, 10.000 filas y 64 columnas. Quita repetidas, reconoce montos chilenos (`1.500` son mil quinientos), explica qué encontró y agrupa por cantidad, suma, promedio, mediana, mínimo o máximo. Exporta CSV estándar o para Excel (`?excel=true`), protegido contra fórmulas. No ejecuta SQL ni fórmulas de los usuarios.

**DocFlow: revisar una factura.** Sirve para no copiar datos a mano ni pagar un IVA mal calculado o la misma factura dos veces. Lee texto, PDF con texto (hasta 20 páginas) o imágenes PNG/JPG (hasta 16 megapíxeles, con Tesseract local). Comprueba RUT, fecha, IVA y total, y avisa si el folio se repite. Una persona aprueba o rechaza, y cada decisión queda registrada. No inventa campos ni usa modelos externos. La factura se dibuja como papel, con el recuadro rojo de RUT y folio; las observaciones van marcadas sobre el dato. «Preguntar al proveedor» solo redacta un mensaje para copiar: no envía nada y la factura sigue por revisar.

**CloudOps: saber si los servicios responden.** Comprueba la portada y las ocho apps publicadas, con su tiempo de respuesta real, y distingue una app caída de una que venía despertando (espera hasta 25 segundos). Se puede comprobar una vez por minuto entre todos los visitantes y nunca acepta direcciones del visitante. Registra incidentes y permite alertas tras 1 a 10 fallos seguidos. No es un monitoreo continuo ni envía correos. Se ve como un libro de turno: ronda, novedades y un resumen para copiar en la entrega.

## Inicio

Desde `labs`, con Python 3.12:

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
$env:LABS_GUEST_MODE = "on"
$env:PANEL_CLAVE = "clave-local-de-prueba"
.\.venv\Scripts\python -m uvicorn app.main:create_app --factory --port 8001
```

Abrir `http://localhost:8001/` (portada), `/datalab`, `/docflow`, `/cloudops`, `/admin` (con `PANEL_CLAVE`) o `/docs` (API). `web/ejemplos/` trae una planilla y una factura ficticias. Sin Tesseract instalado, DocFlow explica que no puede leer imágenes y lo demás funciona igual. Los datos quedan en `labs/data/labs.db`, que no se versiona.

La interfaz está en `web/`, sin framework ni compilación: `labs.js` elige la página y cada laboratorio tiene su módulo (`datalab.js`, `docflow.js`, `cloudops.js`, `admin.js`). `web/marca/` y las IBM Plex de `web/fuentes/` son copias de `portal/`: si cambian allá, se copian acá.

Cada herramienta tiene un aspecto propio, elegido por `data-vista` en `<html>` (lo pone `tema.js` antes de pintar). `labs.css` es la base común y neutra, que también usan `/admin` y `/docs`.

| Vista | Idea | Hoja y letra |
| --- | --- | --- |
| `/` | Tres mesas de trabajo, cada una con su papel | `mesas.css` |
| DataLab | Planilla recibida y planilla limpia, con celdas pintadas | `datalab.css`, Carlito |
| DocFlow | La factura chilena sobre el escritorio de quien paga | `docflow.css`, Archivo Narrow |
| CloudOps | Libro de turno, legible de lejos | `cloudops.css`, Sofia Sans Condensed |

Las tres letras se sirven desde el repositorio con licencia SIL OFL 1.1 (`web/fuentes/OFL-*.txt`). Se abre de día; «Ver de noche», en el pie, recuerda la elección.

`cotejo.js` compara en el navegador la planilla recibida con la que devolvió el servidor. Las filas quitadas y los espacios sobrantes los corrige el servidor; las celdas vacías, los RUT que no calzan, las fechas escritas de otra forma y los textos en columnas de montos solo se señalan, nunca se cambian.

`guia.js` es la guía de cada herramienta: 5 pasos en DataLab, 6 en DocFlow y 5 en CloudOps, con los datos de ejemplo. Avanza cuando la persona hace la acción (`guia.hecho("suceso")`), se puede saltar, cerrar, retomar y repetir desde «Guía», y guarda el avance en `localStorage` (`labs-guia-<herramienta>`).

Sin `LABS_GUEST_MODE`, para varios usuarios fijos se usa `LABS_USER_TOKENS`, un objeto JSON `usuario:token` con claves de al menos 32 caracteres. `LABS_ACCESS_TOKEN` queda solo para compatibilidad local; `APP_ENV=production` exige identidades separadas. `PORTAL_URL` cambia la portada que vigila CloudOps.

## Pruebas

```powershell
python -m pytest -q
```

El recorrido en navegador usa el Playwright de `tests/interrogatorio` (`npm ci` allí primero). Con el servidor arriba y `RATE_LIMIT=off`, desde la raíz:

```powershell
node labs/tests/navegador/recorrido.js http://127.0.0.1:8001 clave-local-de-prueba
node labs/tests/navegador/guia.js http://127.0.0.1:8001
```

## Publicación (modo invitado)

La versión pública corre en Azure Container Apps (`labs-gervasio-std`) con `LABS_GUEST_MODE=on`: cada visitante recibe un espacio propio y temporal, sin registro. Nadie ve lo de otro, puede borrarlo cuando quiera y se borra solo a las `GUEST_TTL_HOURS` horas (24 por defecto). La base SQLite vive en `LABS_DB` (`/data/labs.db`) y se reinicia con el contenedor: es una demo, no un archivo. No debe recibir documentos reales.

| Límite | Valor |
| --- | --- |
| Sesiones nuevas por IP | 10 por hora |
| Escrituras por IP | 60 por minuto |
| Por visitante | 20 planillas, 50 facturas, 50 incidentes y 40 MB |
| En total | 400 MB y 2.000 sesiones |
| Lecturas de planillas y facturas por IP | 120 por minuto |
| Lectura de un PDF | 15 segundos y 1 MB de contenido descomprimido, en un proceso aparte |
| Lectura de un Excel | 60 segundos, en un proceso aparte |
| Texto de una planilla | 5 millones de caracteres (4.000 por celda) |
| Trabajo pesado | Un PDF o imagen, una planilla y una consulta a la vez; si no hay turno, 503 con `Retry-After` |
| Tamaño de cada envío | 5 MB archivos, 256 KB JSON, 8 KB servicios de la portada |

`RATE_LIMIT=off` desactiva los límites por tiempo en pruebas, nunca las cuotas ni los turnos.

`app/aparte.py` lee PDF y Excel en un proceso que se puede matar, sin acceso a las claves y, en Linux, con 256 MB de memoria adicional como máximo. `app/turnos.py` reparte los turnos sin ocupar hilos, para que `/health` siga respondiendo.

`Dockerfile` incluye Tesseract en español. El flujo `.github/workflows/labs.yml` prueba y, en `main`, publica y verifica `/health`. Las claves (`PANEL_CLAVE`, `ANALITICA_DB_URL`, `ASISTENTE_IA_CLAVE` y `CONTACTO_WEBHOOK`) se guardan como secretos de la Container App y llegan por referencia (`SECRETOS` en `scripts/azure-desplegar-app.sh`).

## Administración

Un visitante no necesita un perfil de administrador: solo existe lo suyo. Gervasio tiene `/admin`, con la misma `PANEL_CLAVE` del panel, que el servidor comprueba en cada petición:

| Ruta | Para qué |
| --- | --- |
| `GET /api/panel/laboratorios` | Sesiones abiertas, espacio usado y estado de la configuración. Muestra tamaños, nunca el contenido de un visitante. |
| `POST /api/panel/laboratorios/purgar` | Borra las sesiones vencidas. |
| `DELETE /api/panel/laboratorios/sesiones/{visitante}` | Cierra una sesión y borra sus datos. |
| `POST /api/panel/mensajes/{id}/leido?leido=true` | Marca un mensaje de contacto. |
| `DELETE /api/panel/mensajes/{id}` | Borra un mensaje de contacto. |

## Contador de visitas del portafolio

`portal/analitica.js` envía cada visita, cada clic y la salida de cada página
con el tiempo visible y cuánto se bajó (anónimos: sin cookies ni datos
personales; el servidor agrega ciudad y red aproximadas sin guardar la IP) a `POST /api/visitas`. El panel privado
`https://gervasio.sbs/panel/` los lee desde `GET /api/panel/resumen` con la
clave en la cabecera `Authorization: Bearer <clave>`.

| Variable           | Para qué                                                            |
| ------------------ | ------------------------------------------------------------------- |
| `PANEL_CLAVE`      | Clave del panel. Sin ella el panel responde 503 (cerrado).          |
| `ANALITICA_DB_URL` | PostgreSQL donde guardar las visitas (esquema `analitica`). Acepta cadenas de Prisma (quita `schema` y otros parámetros que no son de libpq). Sin ella, o si no conecta, usa la SQLite de Labs, que se pierde al apagarse el contenedor. |
| `ASISTENTE_IA_CLAVE` | Clave de Groq (plan gratuito) para el respaldo con IA del asistente (`POST /api/asistente/ia`). Sin ella responde 503 y el chat usa sus respuestas propias. Opcional: `ASISTENTE_IA_MODELO` para forzar un modelo; si no, prueba en orden los de producción de Groq y usa el primero al que la cuenta tenga acceso. |
| `ANALITICA_GEO`    | `off` desactiva la ubicación aproximada. Por defecto, en cada sesión nueva se consulta ip-api.com (uso no comercial) y se guardan país, región, ciudad y red u organización; la IP nunca se guarda. |
| `PANEL_ORIGENES`   | Orígenes que pueden enviar visitas y abrir el panel (por defecto `https://gervasio.sbs,https://www.gervasio.sbs`). |

En producción las claves salen de los secretos de GitHub con el mismo nombre
(ver `PUBLICACION.md`). Cinco claves erradas bloquean esa IP 15 minutos.
Los eventos se borran solos a los 180 días.

### Suscripciones de las apps de Windows

Las apps de escritorio piden aquí su permiso firmado y Sereno las activa. El contrato, los
secretos (`SUSCRIPCIONES_FIRMA`, `SUSCRIPCIONES_CLAVE`) y los límites están en
[SUSCRIPCIONES.md](SUSCRIPCIONES.md). Exigen PostgreSQL en producción: sin él responden 503.
Las pruebas también corren en PostgreSQL con `LABS_PRUEBAS_POSTGRES=<cadena de una base vacía>`.

### Propuestas para el agente

`POST /api/asistente/preguntas` admite el motivo `propuesta` con `pregunta`
(hasta 160 caracteres) y `respuesta` (hasta 320). Conserva los controles de
origen, tamaño y frecuencia. El filtro inicial revisa los dos campos y responde
422 cuando rechaza el texto. Un 204 indica recepción para revisión privada.
Al iniciar se agrega la columna opcional `asistente_preguntas.propuesta` en
SQLite o PostgreSQL. No requiere configuración adicional. Las propuestas
aparecen en `asistente.propuestas` del resumen autenticado durante el período
consultado. Solo la revisión manual y un cambio en `asistente/conocimiento.yml`
pueden incorporarlas a la red. Publica Labs antes de activar el formulario.
