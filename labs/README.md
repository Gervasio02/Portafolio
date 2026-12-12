# Laboratorios locales

DataLab conserva archivos tabulares normalizados en SQLite, con perfil de columnas, duplicados, tratamiento opcional de incompletos, distribuciones y exportación CSV protegida contra fórmulas. Admite CSV UTF-8 y XLSX sin fórmulas, hasta 5 MB, 10.000 filas y 64 columnas. La API conserva tanto origen como resultado y política aplicada. No ejecuta SQL ni fórmulas enviados por usuarios.

DocFlow extrae etiquetas de facturas ficticias desde texto UTF-8, PDF con texto o imágenes PNG/JPG mediante Tesseract local. Valida RUT, fecha e importes CLP y requiere revisión humana antes de aprobar. Conserva la fuente, el método de extracción y la auditoría de decisiones; no inventa campos ni usa modelos externos. Limita cada archivo a 5 MB, los PDF a 20 páginas y las imágenes a 16 megapíxeles.

CloudOps registra comprobaciones manuales de la portada y las cinco aplicaciones publicadas con latencia y HTTP reales. Limita su frecuencia a una por minuto, usa una lista de destinos de servidor y nunca acepta URLs del visitante. Conserva hasta 5.000 muestras; no bloquea SQLite mientras consulta la red. Permite registrar y resolver incidentes y configurar alertas locales por entre 1 y 10 fallos consecutivos. Las alertas se evalúan al solicitar comprobaciones y abren un incidente sin duplicarlo mientras siga abierto. No envía correos, no tiene supervisión en segundo plano ni integración con Azure Monitor. No calcula uptime continuo ni inventa despliegues o versiones.

## Inicio

Desde `labs`, con Python 3.12:

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m uvicorn app.main:create_app --factory --port 8001
```

Abrir `http://localhost:8001/datalab`, `/docflow` o `/cloudops`. API en `/docs`. Usar el servidor estático del portal en 8080 para el enlace de regreso. Los datos quedan en `labs/data/labs.db` y no se versionan. Las pruebas usan una base temporal: `python -m pytest -q` desde esta carpeta.

Es una demostración con datos ficticios. El comando escucha solo en la interfaz local. Para varios usuarios configura `LABS_USER_TOKENS` como un objeto JSON `usuario:token`, con claves opacas de al menos 32 caracteres. Cada dataset, documento, incidente y regla de alerta queda aislado por esa identidad. La interfaz conserva el token solo durante la sesión de la pestaña y nunca lo añade a URLs. `LABS_ACCESS_TOKEN` se mantiene únicamente para compatibilidad local compartida; `APP_ENV=production` exige identidades separadas. `PORTAL_URL` cambia la dirección de la portada que vigila CloudOps (por defecto, https://gervasio.sbs). La publicación también requiere HTTPS y una política de retención. No debe procesar documentos reales sin una evaluación adicional.

## Publicación (modo invitado)

La versión pública corre en Azure Container Apps (`labs-gervasio-std`) con
`LABS_GUEST_MODE=on`: cada visitante recibe automáticamente una identidad
aislada y temporal (sin registro). Sus datos se eliminan pasadas
`GUEST_TTL_HOURS` horas (24 por defecto). Límites: 10 sesiones nuevas por hora
y 60 escrituras por minuto por IP (`RATE_LIMIT=off` los desactiva en pruebas).
La base SQLite vive en `LABS_DB` (por defecto `/data/labs.db` en el contenedor)
y se reinicia cuando el contenedor se recicla: es una demo, no un archivo.

`Dockerfile` incluye Tesseract en español para el OCR de DocFlow. El flujo
`.github/workflows/labs.yml` prueba y, en `main`, publica y verifica `/health`.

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

En producción las dos primeras salen de los secretos de GitHub con el mismo
nombre (ver `PUBLICACION.md`). Cinco claves erradas bloquean esa IP 15 minutos.
Los eventos se borran solos a los 180 días.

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
