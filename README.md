# Portafolio de Gervasio Torres

Nueve aplicaciones, tres herramientas de datos y un laboratorio de IA, con datos
ficticios y almacenamiento aislado. La portada en `portal/` presenta los
proyectos en primera persona, con capturas, demos interactivas, un catálogo de
diecisiete proyectos y una bitácora del repositorio. Abre `portal/index.html` para
verla; se publica en <https://gervasio.sbs> (ver [PUBLICACION.md](PUBLICACION.md)).
Incluye un CV web (`portal/cv.html`) y su versión PDF.

| Aplicación                                 | Stack                                           | Decisión que conviene explicar en una entrevista                                                                         |
| ------------------------------------------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| [TaskFlow](taskflow/README.md)             | React, Express, Prisma y PostgreSQL             | Supervisa entregas e incidentes por tablero. El panel resume la distribución y usa los permisos de cada miembro.         |
| [ReservaYa](reservaya/README.md)           | React, FastAPI, SQLAlchemy y PostgreSQL         | Consulta la cancha, elige un turno y controla su ocupación. La base impide las reservas duplicadas.                      |
| [TiendaNova](tiendanova/README.md)         | Next.js, Auth.js, Prisma y PostgreSQL           | Recorre la compra y sigue el pedido hasta la entrega. La confirmación descuenta el inventario dentro de una transacción. |
| [Snake](snake/README.md)                   | React, TypeScript, Express, Prisma y PostgreSQL | Reproduce la partida en el servidor para validar puntajes y conserva desafíos, logros e historial.                       |
| [Interrogatorio](interrogatorio/README.md) | React, FastAPI, SQLAlchemy y PostgreSQL/SQLite  | Genera expedientes deterministas con cronología y conexiones de evidencias sin depender de un modelo externo.            |
| [Laboratorios](labs/README.md)             | FastAPI, Python y SQLite                        | DataLab, DocFlow y CloudOps mantienen resultados, auditoría e identidad aislada sin inventar telemetría.                 |
| [BodegaNet](bodeganet/README.md)           | .NET 10, ASP.NET Core, EF Core y PostgreSQL/SQLite | Kardex con costo promedio ponderado. Un token de concurrencia y un CHECK impiden el stock negativo aunque lleguen dos salidas a la vez. |
| [Modernizador](modernizador/README.md)     | .NET 10, ASP.NET Core y código original de .NET Framework 4.0 | Lleva a .NET 10 el cálculo de cuotas de un sistema de créditos real y demuestra, cuota por cuota, que da lo mismo que el antiguo. |
| [Sellito](https://sellito.gervasio.sbs) (código privado) | JavaScript, Cloudflare Workers y D1 | Escanear el QR solo crea un pedido. El sello existe cuando el dueño lo aprueba, en una sola transacción. |
| [Asistente](asistente/README.md)            | Python, NumPy y JavaScript                      | Red neuronal hecha a mano que responde preguntas de reclutadores en el navegador y aprende de lo que no supo responder. |

## Ejecutar en el computador

Instala Git y Docker con Compose. Descomprime el proyecto y sigue el README de cada aplicación para configurar su `.env.example` y ejecutar `docker compose up --build` desde la carpeta correspondiente. Cada README indica los puertos, la migración y las credenciales de demostración si aplica. Para la portada, abre `portal/index.html` o ejecuta `python -m http.server 8080 --directory portal` desde esta carpeta.

El repositorio público [Gervasio02/Portafolio](https://github.com/Gervasio02/Portafolio)
reúne la portada, las aplicaciones y los laboratorios. Sus flujos de GitHub
Actions están en `.github/workflows/`.

## Cuenta personal de GitHub

La sesión de GitHub abierta en el navegador y la sesión de Git en la terminal se comprueban por separado. En el PC, usa `gh auth status` para verificar qué cuenta está activa. Si la personal no aparece, ejecuta `gh auth login --hostname github.com --web` y selecciona tu perfil personal en la pantalla de GitHub. Si ambas aparecen, usa `gh auth switch --hostname github.com` para seleccionar la personal. No uses la cuenta de empresa como destino de este código.

## Trabajar con Codex y Claude

Ambos asistentes siguen las mismas reglas, escritas en [AGENTS.md](AGENTS.md)
(Claude las carga desde `CLAUDE.md`). En resumen: actualizar antes de empezar,
trabajar en una rama `codex/…` o `claude/…`, abrir un pull request y no subir
secretos. Para que cada uno acceda al repositorio, autoriza la cuenta personal
`Gervasio02` en la integración de GitHub de cada herramienta.

## Operación y costos

- **Portada**: sitio estático en GitHub Pages con el dominio `gervasio.sbs` (gratis, HTTPS incluido).
- **TaskFlow, ReservaYa, Snake e Interrogatorio**: un servicio HTTPS por
  aplicación que ejecute su contenedor y una base autorizada cuando corresponda.
  Si el proveedor pausa servicios por inactividad, la primera solicitud puede
  demorar.
- **TiendaNova**: Vercel Hobby para el proyecto personal y un PostgreSQL administrado, por ejemplo una base dedicada en Supabase. Las compras son simuladas.
- Mantén las credenciales en las variables de entorno de cada proveedor. Crea los datos de demo según el README respectivo. Antes de enlazar una demo pública desde la portada, prueba su flujo principal desde la URL publicada.

Referencias oficiales: [PostgreSQL en Supabase](https://supabase.com/docs/guides/database/overview) y [Vercel Hobby](https://vercel.com/docs/plans/hobby).

Consulta [PUBLICACION.md](PUBLICACION.md) para preparar GitHub y Azure.

## Catálogo y laboratorios

Abre [Laboratorio de IA](portal/laboratorio-ia/index.html) directamente o visita
`/laboratorio-ia/` en el servidor estático del portal. No requiere cuentas, API
ni instalación. Compara búsqueda en listas y rutas, ordenamiento de trabajos,
estrategias voraces, programación dinámica y simulaciones de tres en raya.
Los experimentos usan datos ficticios en memoria. Para repetir una simulación,
usa la misma posición, semilla y cantidad de partidas. En `tests/interrogatorio`,
ejecuta `npm ci`, `npx playwright install chromium` y `npm test`. Para probar
solo el laboratorio usa `npm test -- algoritmos.spec.js laboratorio-ia.spec.js`.

El catálogo en `portal/proyectos/` permite buscar por nombre, tipo y tecnologías
y consultar arquitectura y aprendizajes. DataLab, DocFlow y CloudOps se ejecutan
localmente desde [labs/README.md](labs/README.md); sus enlaces indican esa
condición. La certificación de las once fases, pruebas y límites de publicación
está en [docs/ROADMAP.md](docs/ROADMAP.md).

## Administrar el portafolio

El repositorio de GitHub funciona como gestor de archivos con historial y
recuperación. Abre [Gervasio02/Portafolio](https://github.com/Gervasio02/Portafolio),
elige una carpeta y usa **Edit file** para modificar un archivo; la tecla `.`
abre el editor completo de GitHub. Los cambios de TaskFlow, ReservaYa,
TiendaNova y Snake que llegan a `main` se prueban, construyen y despliegan en
Azure. La operación, las URL públicas y el procedimiento de recuperación están
en [GESTION_PORTAFOLIO.md](GESTION_PORTAFOLIO.md).

## Pruebas con PostgreSQL local en Windows

Usa PowerShell 7, Node 24, las dependencias npm instaladas y el entorno Python de ReservaYa en `reservaya/backend/.venv` con `requirements-dev.txt`. Los [binarios oficiales de PostgreSQL para Windows](https://www.enterprisedb.com/download-postgresql-binaries) pueden extraerse fuera del repositorio, sin instalar un servicio del sistema. En este equipo se verificó PostgreSQL 16.15.

```powershell
.\scripts\Test-LocalDatabases.ps1 -PgBin 'C:\ruta\pgsql\bin'
# Repetir solo una aplicación:
.\scripts\Test-LocalDatabases.ps1 -Application taskflow
```

El valor predeterminado de `PgBin` es `%LOCALAPPDATA%/CodexTools/postgresql-test/pgsql/bin`. El script crea su propio clúster bajo `%LOCALAPPDATA%/CodexTools/postgresql-test/server`, escucha en `127.0.0.1:55432` y mantiene tres bases cuyos nombres terminan en `_test`. Aplica migraciones, genera clientes y ejecuta pruebas de API, interfaz y cobertura existentes. ReservaYa prueba además migraciones de ida y vuelta y operaciones concurrentes.

La contraseña se genera aleatoriamente y se conserva cifrada con la cuenta Windows mediante Export-Clixml. No se guarda en el repositorio ni se imprime. El servidor se detiene al terminar si lo inició el script y las variables de entorno se restauran. El script no descarga dependencias ni modifica bases productivas. Las pruebas de ReservaYa reinician su esquema de pruebas; utiliza exclusivamente el clúster aislado indicado.
