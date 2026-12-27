# Publicación del portafolio

| Parte | Dónde | Cómo se actualiza |
| --- | --- | --- |
| Portada, CV y demos (`portal/`) | GitHub Pages → **https://gervasio.sbs** | Push a `main` → flujo **Publicar portada** |
| TaskFlow, ReservaYa, TiendaNova, Snake, Interrogatorio, Laboratorios | Azure Container Apps (`rg-portafolio-gervasio`, Chile Central) | Push a `main` en su carpeta → su flujo |

Todo se edita desde GitHub (web, `github.dev` con la tecla `.`, GitHub
Desktop, Codex o Claude) y se publica solo al llegar a `main`.

> **¿Por qué la portada no está en Azure?** La suscripción *Azure for Students*
> solo permite crear recursos en Chile Central, México Central, North Central
> US, South Africa North y Canada East, y Azure Static Web Apps no existe en
> ninguna de esas regiones. GitHub Pages es gratis, sirve HTTPS con tu dominio
> y no se apaga nunca (sin arranque en frío). Las apps sí siguen en Azure.

## 1. GitHub Pages (una vez)

1. https://github.com/Gervasio02/Portafolio/settings/pages
2. **Build and deployment → Source: GitHub Actions**.
3. **Custom domain:** `gervasio.sbs` → **Save**. Cuando el DNS valide, marca
   **Enforce HTTPS**.
4. **Actions → Publicar portada → Run workflow** (rama `main`).

## 2. DNS en Hostinger (hPanel → Dominios → gervasio.sbs → DNS / Nameservers)

Borra primero los registros `A` de `@` y el `CNAME` de `www` que Hostinger crea
por defecto (estacionamiento) y agrega:

| Tipo  | Nombre | Apunta a              |
| ----- | ------ | --------------------- |
| A     | `@`    | `185.199.108.153`     |
| A     | `@`    | `185.199.109.153`     |
| A     | `@`    | `185.199.110.153`     |
| A     | `@`    | `185.199.111.153`     |
| CNAME | `www`  | `gervasio02.github.io` |

La propagación tarda de minutos a unas horas. GitHub emite el certificado
HTTPS automáticamente. Documentación:
[dominio personalizado en GitHub Pages](https://docs.github.com/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site).

## 3. Apps sin espera

Las Container Apps escalan a cero cuando nadie las usa (sin costo en reposo).
`portal/despertar.js` las despierta en cuanto alguien abre la portada, el
catálogo o una página de proyecto, y muestra «En línea» cuando ya responden.
Si el visitante hace clic antes, ve `portal/cargando/`: una pantalla de espera
con el avance, datos del proyecto y redirección automática cuando la app
responde. `portal/estado/` muestra en vivo cuáles responden.
Si algún día prefieres que nunca se apaguen: en cada Container App,
**Escala → Mínimo de réplicas = 1** (tiene costo mensual).

## 4. Interrogatorio y Laboratorios

`interrogatorio-gervasio-std` y `labs-gervasio-std` existen en el entorno
`portfolio-gervasio-standard` con la identidad `id-portafolio-apps-pull` para
leer el registro. Sus flujos (`interrogatorio.yml`, `labs.yml`) usan
`scripts/azure-desplegar-app.sh` para publicar cada versión. El secreto
`JWT_SECRET` de Interrogatorio se genera dentro del flujo; nadie lo ve.

## 5. BodegaNet (.NET)

`bodeganet-gervasio-std` la crea el flujo `bodeganet.yml` la primera vez que
llega a `main`, copiando el entorno y la identidad de registro de Snake
(`scripts/azure-desplegar-app.sh`). Sin configurar nada, la demo usa SQLite
dentro del contenedor y se reinicia cada vez que la app se apaga por
inactividad (vuelve a sembrar los datos de ejemplo).

Es lo esperado en la demo: cada visitante trabaja en una copia temporal y no usa
la base principal. Para usarla en una empresa, con datos que se conserven, hacen
falta dos cosas: `BODEGANET_MODO=empresa` en la Container App y el secreto
`BODEGANET_DATABASE_URL` en GitHub → *Settings → Secrets and variables → Actions*,
con la URL de un PostgreSQL
(`postgres://usuario:clave@host:5432/base?sslmode=require`). Después, vuelve a
ejecutar *Actions → BodegaNet → Run workflow* en `main`; las migraciones se
aplican al arrancar.

## 5b. Rentacar (Node.js, carpeta `flota/`)

`flota-gervasio-std` la crea el flujo `flota.yml` la primera vez que llega a
`main`, igual que BodegaNet. Reemplaza a Control de Flota y conserva su
carpeta, su app de Azure y su URL. Corre con `RENTACAR_DEMO=1` (viene en el
Dockerfile): autos, precios y personas de ejemplo, y una copia privada en
memoria por visitante. Necesita `APP_URL` con la URL pública exacta (si no
coincide, los formularios responden 403), `TRUST_PROXY=1`, 512 MB o más y una
sola réplica. No necesita volumen ni secretos.

## 5c. Modernizador (.NET)

`modernizador-gervasio-std` la crea el flujo `modernizador.yml` la primera vez
que llega a `main`, igual que BodegaNet. No usa base de datos ni secretos. El
flujo es más largo que los otros: graba con el programa antiguo en Windows,
repite los cálculos en Linux y publica esa misma compilación, sin volver a
compilar. Antes de publicar prueba la imagen con el procesador y la memoria
que tendrá en Azure.

Para volver a una versión anterior: *Actions → Modernizador → Run workflow* en
`main`, con el commit completo de esa versión en `volver_a`. Pone la imagen que
ya está en el registro y comprueba la ruta de salud. El siguiente cambio que
llegue a `main` vuelve a publicar la versión nueva.

## 6. Panel privado de visitas

1. GitHub → *Settings → Secrets and variables → Actions → New repository secret*:
   - `PANEL_CLAVE`: la clave que usarás para entrar (no va en el código porque
     el repositorio es público).
   - `ANALITICA_DB_URL` (recomendado): cadena de un PostgreSQL para que las
     visitas no se pierdan; puede ser el mismo servidor de TaskFlow, porque se
     guardan en un esquema aparte (`analitica`).
2. *Actions → Laboratorios → Run workflow* (rama `main`) para aplicar los cambios.
3. Entra en https://gervasio.sbs/panel/ (también desde el punto discreto «·» al
   final del pie de la portada). Marca «No contar mis visitas» para no inflar
   las cifras.

## 6. Asistente del portafolio

La red propia no necesita configuración: se entrena en GitHub Actions al
publicar la portada. Para el respaldo con IA (preguntas que la red no
reconoce):

1. Crea una cuenta gratuita en https://console.groq.com y genera una API key.
2. Guárdala en GitHub como secreto `ASISTENTE_IA_CLAVE`.
3. *Actions → Laboratorios → Run workflow*.

Sin esa clave el chat funciona igual, solo que responde «no estoy seguro» con
un enlace de búsqueda. Para enseñarle, revisa la sección «Asistente» del panel privado y
edita `asistente/conocimiento.yml` (detalle en `asistente/README.md`).

## Suscripciones de las apps de Windows

1. En tu PC, una sola vez, crea las claves. No aparecen en pantalla:
   `python labs/scripts/claves_suscripciones.py --carpeta .local/suscripciones`
   (necesita `pip install cryptography`).
2. En GitHub → *Settings → Secrets and variables → Actions* crea dos secretos:
   `SUSCRIPCIONES_FIRMA` con el contenido de `firma-privada.txt` y `SUSCRIPCIONES_CLAVE`
   con el de `clave-sereno.txt`.
3. Guarda una copia de esa carpeta fuera del computador. Sin la firma privada, las apps ya
   instaladas no podrían recibir permisos nuevos.
4. *Actions → Laboratorios → Run workflow* (rama `main`).

## Publicar la versión de la auditoría de diciembre de 2026

1. **Respaldar** la base de PostgreSQL: TaskFlow, ReservaYa, TiendaNova y Snake
   traen migraciones que corren solas al iniciar.
2. **Crear claves nuevas para Laboratorios** (`PANEL_CLAVE`, `ANALITICA_DB_URL`,
   `ASISTENTE_IA_CLAVE` y, si se usa, `CONTACTO_WEBHOOK`) y guardarlas solo en
   los secretos de GitHub. No ponerlas en Azure a mano ni publicar todavía: el
   flujo anterior las dejaría a la vista otra vez.
3. **Publicar juntos** Laboratorios y BodegaNet. El script de despliegue ahora
   recibe las claves en `SECRETOS` y las guarda como secretos de la Container
   App. Después, desactivar las revisiones antiguas de Laboratorios, que
   conservan las claves anteriores.
4. **Definir**, si se quiere usar la administración: `ADMIN_CLAVE` en
   Interrogatorio; `ADMIN_USUARIO` y `ADMIN_CLAVE` en Snake.
5. **Conectar Interrogatorio a su base.** Tiene una base propia en el servidor
   PostgreSQL y su conexión está guardada como el secreto `database-url` de la
   Container App. Con la versión nueva ya publicada, se activa una sola vez con
   `az containerapp update --set-env-vars DATABASE_URL=secretref:database-url`;
   los despliegues siguientes la conservan. BodegaNet no necesita base para la
   demo: solo con `BODEGANET_MODO=empresa`.
6. **Comprobar** que las nueve rutas de salud respondan con
   `Access-Control-Allow-Origin: *` y recién ahí publicar `portal/`.

El detalle de la auditoría de diciembre de 2026 y la forma de volver atrás de
cada app están en la bóveda de notas, no en este repositorio.

## Comprobación final (usuarios finales)

Desde un teléfono y un computador que no sean el tuyo:

1. Abre https://gervasio.sbs y espera a que los proyectos marquen «En línea».
2. Snake: juega una partida y revisa el ranking.
3. Interrogatorio: entra como invitado, interroga y acusa.
4. TaskFlow, ReservaYa, TiendaNova: entra con cada usuario de demostración que muestra su pantalla de ingreso.
   BodegaNet: entra como bodeguero, registra una salida y revisa el kardex.
   Rentacar: cotiza y paga como cliente, y revisa el pedido como administrador.
5. Laboratorios: procesa los datos de ejemplo en DataLab, extrae una factura en
   DocFlow y ejecuta una comprobación en CloudOps.
6. Descarga el CV en PDF desde la sección de contacto.

## 7. Mensajes de contacto (opcional)

Los mensajes del formulario de la portada se guardan en labs y se ven en el
panel privado. Si además quieres recibirlos en Discord, crea un webhook en tu
servidor (Ajustes del canal → Integraciones → Webhooks) y guárdalo como secreto
de GitHub `CONTACTO_WEBHOOK`; luego *Actions → Laboratorios → Run workflow*.
Para que los mensajes y el historial de `/estado` sobrevivan a los reinicios,
configura `ANALITICA_DB_URL` (sección 6).
