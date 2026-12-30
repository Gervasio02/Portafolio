# Instrucciones para agentes (Codex, Claude y otros)

Este archivo es la fuente única de reglas para cualquier asistente de IA que
trabaje en el repositorio. Codex lo lee como `AGENTS.md`; Claude lo carga
desde `CLAUDE.md`. Si cambias una regla, cámbiala **aquí**.

Responde y escribe siempre en **español** (código, commits y documentación).

## Qué es este repositorio

Portafolio de Gervasio Torres (analista programador y egresado de Ingeniería Informática, Chile).
Cuenta de GitHub personal: `Gervasio02`. Nunca uses una cuenta de empresa.

| Carpeta           | Stack                                        | Despliegue                        |
| ----------------- | -------------------------------------------- | --------------------------------- |
| `portal/`         | HTML, CSS y JS sin frameworks                | GitHub Pages → https://gervasio.sbs |
| `taskflow/`       | React, Express, Prisma, PostgreSQL           | Azure Container Apps              |
| `reservaya/`      | React, FastAPI, SQLAlchemy, PostgreSQL       | Azure Container Apps              |
| `tiendanova/`     | Next.js, Auth.js, Prisma, PostgreSQL         | Azure Container Apps              |
| `snake/`          | React, TypeScript, Express, Prisma           | Azure Container Apps              |
| `interrogatorio/` | React, FastAPI, SQLAlchemy                   | Azure Container Apps              |
| `labs/`           | FastAPI, Python, SQLite (modo invitado)      | Azure Container Apps              |
| `bodeganet/`      | .NET 10, ASP.NET Core Razor Pages, EF Core, PostgreSQL/SQLite | Azure Container Apps |
| `flota/`         | Rentacar: Node.js 24, node:sqlite, Docker (demo con datos ficticios) | Azure Container Apps |
| `modernizador/`   | .NET 10, ASP.NET Core Razor Pages y código original de OpenCBS (.NET Framework 4.0) | Azure Container Apps |
| `caja/`           | C#, .NET 10, WPF, SQLite (escritorio para Windows) | `.zip` portable en GitHub Releases; no va a Azure |
| `asistente/`      | Red neuronal en Python/NumPy (chat del portal) | Se entrena en CI y se publica con `portal/` |
| `tests/interrogatorio/` | Playwright para todo `portal/`         | CI                                |

URLs públicas: `GESTION_PORTAFOLIO.md`. Publicación: `PUBLICACION.md`. Recuperación ante pérdida de archivos o cuentas: `RECUPERACION.md`.

## Dónde se trabaja

Todo el trabajo del portafolio y de sus proyectos se coordina desde una sola
copia: `C:\Users\gerva\Developer\Personal\Portafolio` (chat **💻 Portafolio**
en Claude Code). Si otro chat, sesión o herramienta (Codex, ChatGPT, otro chat
de Claude) cambia algo del portafolio, lo entrega como rama o PR en
`Gervasio02/Portafolio`, y esa copia lo revisa antes de fusionarlo. Las copias de
`Documents\ChatGPT\Portafolio\` son respaldos antiguos: no se editan.

## Trabajo entre dos IAs (evitar conflictos)

1. **Antes de empezar:** `git pull` (o `git fetch` + revisar `git log origin/main`).
   La otra IA puede haber subido cambios desde otra copia del repo.
2. **Trabaja en una rama** con prefijo de la herramienta: `codex/<tema>` o
   `claude/<tema>`. Abre un pull request hacia `main`; no hagas push directo a
   `main` salvo que Gervasio lo pida.
3. **Un tema por rama.** No mezcles rediseños con cambios de backend.
4. Al terminar, deja en la descripción del PR: qué cambió, cómo se probó y qué
   quedó pendiente. Así la otra IA puede continuar sin adivinar.
5. No reescribas historial (`push --force`) en ramas compartidas.

## Reglas de código

- Mantén el stack y el estilo de cada app; no mezcles frameworks entre proyectos.
- `portal/` debe funcionar sin backend y sin pasos de build: abrir
  `portal/index.html` tiene que bastar. Usa rutas **relativas** para que
  funcione igual en local, en vistas previas y en https://gervasio.sbs.
- `portal/apps.js` es el registro único de las apps de Azure (nombre, URL,
  ruta de salud y datos para la espera). Cárgalo antes de `despertar.js`.
- `portal/despertar.js` despierta las apps de Azure al abrir una página: todo
  enlace a una app en vivo lleva `data-salud="<url de salud>"` y un
  `<span class="estado" data-estado>` para mostrar su estado. Si alguien abre
  una app que aún no responde, el clic pasa por `portal/cargando/?app=<id>`,
  una pantalla de espera que la lleva a la app apenas responde. Solo acepta
  ids de `apps.js` (nunca URLs libres).
- `portal/estado/` mide desde el navegador cuánto tarda cada app y
  `portal/arquitectura/` explica cómo se conectan las piezas. Si agregas una
  app, súmala a `apps.js` y al diagrama.
- `portal/a-pedido/` muestra el método de trabajo con un caso ficticio
  (Ferretería El Roble) y `portal/casos/` los casos de estudio. El caso de la
  práctica es **anónimo**: nunca nombres de sistemas, tablas, empresas del
  grupo ni datos del cliente. Los enlaces cortos (`portal/tf/`, `rv/`, …)
  redirigen a `cargando/?app=<id>`.
- 3D: `portal/vendor/three.min.js` es Three.js r187 recortado (regenerar con
  `scripts/three/construir.sh`). `portal/modelos3d.js` construye los modelos con
  código; `hero3d.js` (emblema de la portada, solo escritorio, con respaldo SVG)
  y `portal/3d/` (Taller 3D) los usan. El emblema descarga Three.js recién con
  la primera interacción (no en la carga inicial); nunca con «reducir
  movimiento» y solo se anima en pantalla, a 30 cuadros por segundo. Si usas
  una clase nueva de Three.js, agrégala a `scripts/three/entrada.js`.
- Tema claro opcional: `tema-modo.js` (en el `<head>` de cada página) agrega el
  botón y aplica la elección; los colores claros viven en `tema-claro.css`.
  El tema oscuro sigue siendo el predeterminado. No uses `style="…"` en el HTML:
  la CSP lo bloquea.
- `flota/` contiene **Rentacar** (arriendo y venta de autos), que reemplazó a
  Control de Flota y conserva la carpeta, la app de Azure y la URL. Se publica
  como demo con `RENTACAR_DEMO=1`. No agregues patentes, nombres ni montos
  reales, no nombres a ninguna empresa y no digas que lo usa un cliente ni que
  procesó cobros reales.
- `portal/cuadra/`, `portal/sereno/` y `portal/empleo/` son **muestras** de herramientas
  con código privado: páginas estáticas, con datos inventados y una CSP que bloquea toda
  conexión. La excepción es Sereno: mide en vivo las apps de `apps.js`, y su CSP enumera solo
  esos orígenes. Si agregas una app, pide al proyecto de Sereno que regenere la muestra; una
  prueba lo exige. Ninguna lleva `analitica.js` ni `asistente.js`; esos van en su ficha
  (`portal/casos/<id>/`). No las edites aquí: las genera el proyecto privado de cada una.
  Sereno y el agente de empleo se presentan como de uso personal. Nunca agregues datos
  reales, direcciones del panel verdadero ni enlaces a él.
- **Sellito** (tarjeta de sellos) vive en su propio repositorio privado y se publica en
  Cloudflare, no en Azure: no va en `apps.js` ni lleva `data-salud`, porque no se apaga.
  Aquí solo están su entrada en la portada, su ficha (`portal/casos/sellito/`) y sus
  capturas, tomadas de la demostración con datos inventados. No escribas que lo usa un
  negocio real mientras no sea cierto.
- `portal/laboratorio-ia/`: cinco familias de algoritmos (búsqueda,
  ordenamiento, voraces, programación dinámica y probabilísticos) con
  escenas en `ia.js` (`vistas` y `titulos`). La escena «Reparto» de Voraces
  vive en `rutas.js`: vecino más cercano, 2-opt y reubicación, comparado con
  el óptimo exacto hasta 8 paradas.
- Portada, de arriba abajo: «¿Qué necesitas resolver?» (lleva a la app que
  corresponde a cada necesidad), proyectos (las 9 apps y, aparte, «Herramientas
  más pequeñas» con DataLab, DocFlow, CloudOps y el laboratorio de IA),
  «Módulos destacados» (automatización de facturas, Taller 3D, Caja y Cuadra, con captura),
  «Herramientas que hice para mí» (muestras de Sereno y del agente de empleo),
  «Cómo trabajo» (las seis etapas de App a pedido), trayectoria y contacto.
  Gervasio ya se presenta como desarrollador full stack: no escribas que
  busca su primer puesto.
- `labs/app/publico.py` atiende a la portada sin datos personales:
  `/api/contacto` (formulario de la portada; los mensajes se ven en el panel
  privado y, si existe el secreto opcional `CONTACTO_WEBHOOK` con un webhook
  de Discord, también llegan ahí), `/api/publico/medicion` (cada visita aporta
  una vez por servicio cuánto tardó la app, desde `despertar.js`; así nada
  despierta las apps por su cuenta), `/api/publico/disponibilidad` (historial
  de 30 días en `/estado`) y `/api/publico/metricas` (página `/metricas`).
- `portal/novedades/` se genera con `scripts/novedades.py` desde los PR
  fusionados (título terminado en «(#N)»); el flujo «Publicar portada» lo
  regenera antes de subir a GitHub Pages, junto con `feed.xml` (RSS).
- `portal/analitica.js` cuenta visitas y clics de forma anónima (backend en
  `labs/app/analitica.py`). Inclúyelo en toda página pública nueva; nunca en
  `portal/panel/`, que es privado (`noindex`, fuera del sitemap y con clave en
  el secreto `PANEL_CLAVE`). Enlaces que no deben contarse: `data-no-contar`.
- `portal/asistente.js` es el chat «Pregúntale a mi portafolio»: va en toda
  página pública, con `<link rel="preload" href="asistente.css" as="style">`
  (no bloquea el primer pintado: el script aplica la hoja antes de mostrar el
  botón). Su conocimiento está en
  `asistente/conocimiento.yml` (solo datos reales de Gervasio); si cambias
  textos del portafolio que el asistente cita (proyectos, cifras, stack,
  formación), actualiza también ese archivo. `asistente/caracteristicas.py`
  y `portal/asistente/red.js` deben calcular el mismo vector.
- El CV vive en `portal/cv.html` (+ `cv.css`). Si lo cambias, regenera
  `portal/cv/Gervasio-Torres-CV.pdf` imprimiendo esa página a PDF (A4).
  Nunca publiques RUT, dirección, teléfono ni fecha de nacimiento.
- Logo GE: el emblema vive en `portal/marca/emblema.svg` y va junto al nombre
  en la cabecera de cada página (`<img class="emblema">`). Los íconos del
  navegador son `favicon.svg`, `favicon.ico`, `apple-touch-icon.png` e
  `icono-192.png`/`icono-512.png` (manifiesto) en la raíz de `portal/`. No
  edites esos SVG a mano: traen credenciales de contenido (C2PA). Sus letras
  son blancas: en el tema claro el emblema va sobre una placa oscura
  (`tema-claro.css`), con relleno en px, nunca en %.
- Imágenes del portal en `portal/capturas/`, en WebP (720 y 1200 px; las
  capturas de TaskFlow, BodegaNet y Rentacar también en 1000 px para
  teléfonos de alta densidad) con un
  PNG/JPG de respaldo solo cuando se use en `<picture>`.
- La portada (`portal/index.html`) es HTML estático escrito a mano.
  El catálogo (`portal/proyectos/`) se genera desde `portal/projects-data.js`.
  Si agregas o cambias un proyecto, actualiza **ambos**, y también la versión
  en inglés `portal/en/` (se genera con `python scripts/en/generar.py`, enlazada
  con `hreflang`; el resto del sitio sigue en español).
- Estilo visual: oscuro y de estilo gamer. Fondo negro violáceo `#0b0812`,
  superficies `#14101f`, texto `#f1ecfa`, acento rojo neón `#ff2e63` y
  morado neón `#a855f7`/`#c084fc` como segundo color. Los brillos
  (`box-shadow`/`text-shadow`) se reservan para lo interactivo y las cifras;
  sin texto en mayúsculas sostenidas. Tipografía IBM Plex Sans/Mono servida
  desde `portal/fuentes/`. Variables en `portal/portada.css` (portada) y
  `portal/tema.css` (interiores). El CV impreso (PDF) mantiene su estilo claro para impresión.
- `portal/animaciones.js` anima la portada (consola que escribe y aparición al
  hacer scroll con cifras que cuentan) y `portal/efectos.js` dibuja el fondo
  espacial fijo de toda la página (estrellas, dos planetas tenues, estrella
  fugaz ocasional y partículas conectadas) y la serpiente del pie (canvas que solo se
  anima en pantalla y con la pestaña visible). La línea neón de la cabecera es
  CSS. Todo debe verse igual sin JavaScript, respetar `prefers-reduced-motion`
  y animar solo `transform`/`opacity` o canvas acotado. En los canvas: medidas
  desde `ResizeObserver` (nunca leer `clientWidth` en medio del script), lo
  quieto pintado una vez por tamaño y un solo ciclo de dibujo por efecto.
- Carga inicial de la portada: solo bloquean `tema-claro.css`, `tema-modo.js`
  (evita el parpadeo del tema) y `portada.css`, que trae copiadas las
  `@font-face` de `fuentes/fuentes.css` (si cambias una, cambia la otra).
- `despertar.js` junta las mediciones y las envía en un solo lote a
  `/api/publico/medicion` cuando terminan los pings o al salir de la página,
  nunca durante la carga.
- El texto está en primera persona, concreto y con tono humano: cuenta qué
  hace cada proyecto y qué fue lo difícil. Evita frases de marketing, jerga
  vacía y datos personales que Gervasio no haya entregado. Los bloques
  marcados `<!-- EDITA: ... -->` los completa Gervasio.
- Solo datos ficticios. Nada de credenciales reales en el repo: van en `.env`
  (ignorado) y en `.env.example` solo con valores de ejemplo.
- Al cambiar una app, actualiza su `README.md` (ejecución, puertos,
  migraciones, credenciales de demo).

## Caja: perfiles y claves de demostración

`caja/` es una app de escritorio: no tiene URL ni ruta de salud, así que no va en
`portal/apps.js`. `caja.yml` la prueba en Windows en cada cambio y, al subir la etiqueta
`caja-v<versión>`, publica en Releases el .zip que descarga el portal.

Los cinco negocios de demostración son ficticios y comparten las mismas claves:

| Perfil  | Persona  | PIN    | Qué puede hacer                                        |
| ------- | -------- | ------ | ------------------------------------------------------ |
| Dueño   | Marta    | `2580` | Todo                                                   |
| Cajero  | Benjamín | `1470` | Vender, cobrar, fiar dentro del límite, recibir abonos y manejar la caja |

El cajero necesita el PIN del dueño para anular o devolver, cambiar precios, pasar el
tope de descuento, fiar sobre el límite, corregir stock, editar productos, ver
ganancias, cambiar ajustes, recuperar respaldos y borrar los datos de un cliente.

| Rubro         | `--demo`       | Negocio ficticio         | Carpeta de datos (`%USERPROFILE%`) |
| ------------- | -------------- | ------------------------ | ---------------------------- |
| Almacén       | `Almacen`      | Almacén Don Lucho        | `Caja-demo\almacen`      |
| Ferretería    | `Ferreteria`   | Ferretería La Tuerca     | `Caja-demo\ferreteria`   |
| Pescadería    | `Pescaderia`   | Pescadería Caleta Sur    | `Caja-demo\pescaderia`   |
| Comida rápida | `ComidaRapida` | El Carrito de la Esquina | `Caja-demo\comidarapida` |
| Otro          | `Otro`         | Bazar Todo Junto         | `Caja-demo\otro`         |

Al abrir `Caja.exe` a secas y sin datos, la pantalla inicial ofrece estos cinco negocios y,
aparte, «Usarla en mi negocio». Para ir directo a uno, desde `caja/` y después de publicar:
`.\publicado\Caja\Caja.exe --demo Almacen`. Todas las copias del programa comparten esa
carpeta. Para partir de cero, cierra la app y borra la carpeta del rubro. Para pruebas
que no deban tocarla, agrega `--datos .\datos-prueba\<nombre>`.

- La entrada muestra rol y PIN solo en los negocios de demostración. En un negocio real no
  deben aparecer nunca: hay pruebas de eso y no se quitan.
- No uses teclas F para nada nuevo: en muchos notebooks apagan el wifi o el brillo. Cobrar
  es Ctrl + Enter.
- La app se llama **Caja**. Si existe `%LOCALAPPDATA%\Caja de Barrio`, sigue leyendo esos
  datos: no quites esa compatibilidad.
- Estos PIN son solo para la demostración. En un negocio real, el primer uso pide
  crear los propios: nunca los reutilices ni escribas aquí claves o códigos de
  recuperación de un cliente.
- La boleta dice siempre «Simulación · sin validez tributaria». No quites ese texto.

## Usuarios de demostración

Cada app web muestra en su pantalla de ingreso los usuarios para probar, con qué
puede hacer cada uno y una guía. Son **alias públicos**: abren una copia privada del
visitante con ese rol, nunca una cuenta compartida ni una real, y solo existen con la
demostración habilitada. Si cambias uno, cámbialo también en su ficha del portal.

| App | Rol | Usuario | Clave |
| --- | --- | --- | --- |
| TaskFlow | Administrador | `admin@taskflow.test` | `Admin.Demo2026` |
| TaskFlow | Integrante | `equipo@taskflow.test` | `Equipo.Demo2026` |
| ReservaYa | Dueño | `dueno@reservaya.test` | `Dueno.Demo2026` |
| ReservaYa | Jugador | `jugador@reservaya.test` | `Jugador.Demo2026` |
| TiendaNova | Dueño | `dueno@tiendanova.test` | `Dueno.Demo2026` |
| TiendaNova | Cliente | `cliente@tiendanova.test` | `Cliente.Demo2026` |
| BodegaNet | Administrador | `admin@bodeganet.test` | `Admin.Demo2026` |
| BodegaNet | Bodeguero | `bodega@bodeganet.test` | `Bodega.Demo2026` |
| BodegaNet | Consulta | `consulta@bodeganet.test` | `Consulta.Demo2026` |
| Rentacar | Administrador | `administrador` | `Admin-Rentacar-2026` |
| Rentacar | Cliente | `cliente` | `Cliente-Rentacar-2026` |
| Rentacar | Cliente nuevo | `cliente.nuevo` | `Nuevo-Rentacar-2026` |
| Snake | Moderador (solo mira) | `moderador` | `Moderador.Demo2026` |
| Interrogatorio | Observador (solo mira) | `observador` | `Observador.Demo2026` |

Snake e Interrogatorio se juegan sin cuenta; su administración es de solo lectura porque
contiene partidas de personas reales. DataLab, DocFlow y CloudOps no tienen roles: son
herramientas individuales con espacio propio.

## Modernizador: qué no se cambia

- `modernizador/antiguo/original/` es código ajeno, copiado byte por byte: no se edita ni se formatea.
- Los resultados de `modernizador/casos/` los graba el programa antiguo en Windows. Nunca se
  escriben a mano ni con el módulo nuevo, aunque parezcan un error.
- Una diferencia entre el antiguo y el nuevo solo se acepta con la aprobación de Gervasio, en
  `casos/diferencias-aceptadas.json`.
- Toda la carpeta es LGPL 3 o posterior. No copies ese código a otras apps.

## Todo en local

`node scripts/local/levantar.mjs --fondo` levanta las nueve apps sin Docker (puertos
4101 a 4109, con PostgreSQL embebido) y `node scripts/local/servir-portal.mjs`, el
portal en `http://localhost:8080` con sus botones apuntando a ellas. `estado` y
`detener` son los otros dos comandos. Las claves locales se crean solas en `.local/`,
que git ignora. Usa `localhost`, no `127.0.0.1`: las sesiones dependen de esa dirección.

Las demos son privadas por visitante: ninguna prueba ni cambio debe volver a una cuenta
compartida. La administración real de Interrogatorio, Snake y Laboratorios (`/admin`)
solo existe si se definen sus claves en el servidor.

## Comandos de verificación

| Qué                  | Comando (desde la carpeta indicada)                                   |
| -------------------- | --------------------------------------------------------------------- |
| Portal               | `tests/interrogatorio`: `npm ci && npx playwright install chromium && npm test` |
| Ver portal en local  | raíz: `python -m http.server 8080 --directory portal`                 |
| TaskFlow             | `taskflow`: `npm ci && npm run lint && npm test && npm run build` (requiere PostgreSQL) |
| ReservaYa backend    | `reservaya/backend`: `python -m pytest`                               |
| ReservaYa frontend   | `reservaya/frontend`: `npm ci && npm run lint && npm test && npm run build` |
| TiendaNova           | `tiendanova`: `npm ci && npm run lint && npm test && npm run build`   |
| Snake                | `snake`: `npm ci && npm test && npm run build`                        |
| Interrogatorio       | `interrogatorio/backend`: `python -m pytest`; `interrogatorio/frontend`: `npm run build` |
| Labs                 | `labs`: `python -m pytest -q`                                         |
| BodegaNet            | `bodeganet`: `dotnet test BodegaNet.sln && dotnet format BodegaNet.sln --verify-no-changes` (con `BODEGANET_PRUEBAS_POSTGRES` prueba también en PostgreSQL) |
| Rentacar             | `flota`: `npm ci && npm test`                                         |
| Modernizador         | `modernizador`: `dotnet build antiguo/motor/OpenCBS.Engine.csproj -c Release && dotnet test pruebas/Pruebas.csproj -c Release`; el resto, en su README |
| Caja                 | `caja` (solo Windows, SDK de .NET 10): `dotnet test tests/Caja.Pruebas` y `dotnet test tests/Caja.PruebasEscritorio` |
| Publicar Caja        | `caja`: `.\scripts\publicar.ps1` (con `-Dotnet <ruta>` si el SDK no está en el PATH) |
| Asistente            | raíz: `pip install -r asistente/requirements.txt && python -m pytest -q asistente/tests` |

Si no puedes ejecutar algo (por ejemplo, falta PostgreSQL), dilo en el PR con
el comando exacto. CI (`.github/workflows/`) corre todo en cada push y PR.

Antes de dar por terminado un cambio en `portal/`, revísalo en 1440, 390 y
320 px de ancho, sin desbordes horizontales.

## Despliegue (ojo: llegar a `main` publica)

- Push a `main` con cambios en `taskflow/`, `reservaya/`, `tiendanova/`,
  `snake/`, `interrogatorio/`, `labs/`, `bodeganet/`, `flota/` o `modernizador/` → pruebas → imagen en Azure Container
  Registry → nueva revisión en Azure Container Apps (grupo
  `rg-portafolio-gervasio`). Las apps nuevas usan `scripts/azure-desplegar-app.sh`.
- Push a `main` con cambios en `portal/` → pruebas Playwright → GitHub Pages
  (https://gervasio.sbs, DNS en Hostinger). Azure Static Web Apps no está
  disponible en las regiones que permite la suscripción Azure for Students.
- Los secretos de una app llegan a `scripts/azure-desplegar-app.sh` en `SECRETOS`
  (`nombre:VARIABLE`) y quedan como secretos de la Container App. Nunca como
  `VAR=valor`, que se ve en Azure.
- Publica primero las apps y después `portal/`, en PR distintos: el portal espera
  las rutas de salud nuevas.
- `caja/` no va a Azure. Para publicar una versión: sube el número en
  `caja/Directory.Build.props`, fusiona, crea la etiqueta `caja-v<versión>` y, cuando
  exista la descarga, cambia el enlace en `portal/casos/caja/index.html`. `caja/publicado/` y
  `caja/datos-prueba/` están fuera de git.
- Nunca escribas tokens, secretos ni cadenas de conexión: los configura
  Gervasio en GitHub (Settings → Secrets and variables) o en Azure.

## Archivos locales que no se suben

`CONTROL.local.md` y cualquier `.env` están en `.gitignore`.
