// Levanta todo el portafolio en este computador (Windows, Node 24, Python 3.12
// y .NET 10), sin Docker ni PostgreSQL instalado.
//
// Uso, desde la raíz del repositorio:
//   node scripts/local/levantar.mjs preparar [app…]  Instala, compila, crea las bases,
//                                                    migra y siembra datos ficticios.
//                                                    Se puede repetir: no borra ni duplica.
//   node scripts/local/levantar.mjs [app…]           Inicia PostgreSQL y las apps.
//                                                    Ctrl+C detiene todo lo que inició.
//   node scripts/local/levantar.mjs [app…] --fondo   Igual, pero sin ocupar la terminal.
//   node scripts/local/levantar.mjs detener          Detiene lo iniciado, con o sin --fondo.
//   node scripts/local/levantar.mjs estado           Solo consulta las rutas de salud.
//
// Apps: taskflow (4101), reservaya (4102), tiendanova (4103), snake (4104),
// interrogatorio (4105), bodeganet (4106), flota (4107), labs (4108) y
// modernizador (4109). Sin nombres, son todas. Ábrelas con
// http://localhost:<puerto>, no con 127.0.0.1: las sesiones dependen de esa
// dirección.
// El portal va aparte: node scripts/local/servir-portal.mjs (puerto 8080).
//
// Todo queda en .local/ (ignorado por git):
//   claves.json  claves al azar de este computador, creadas la primera vez
//   postgres/    PostgreSQL 16 embebido y sus datos (puerto 5440, solo 127.0.0.1)
//   datos/       bases SQLite de interrogatorio, bodeganet, flota y labs
//   python/      un entorno virtual por app
//   bodeganet/   BodegaNet compilada
//   modernizador/ Modernizador compilado
//   registros/   salida de cada app (<app>.log) y de su preparación (preparar-<app>.log)
// Para empezar de cero: detener, borrar .local/ y volver a preparar.
//
// BodegaNet y Modernizador necesitan el SDK de .NET 10. Se busca en DOTNET_ROOT, en
// %LOCALAPPDATA%\CodexTools\dotnet-bodeganet y en Archivos de programa.
//
// Es solo para desarrollo: usa las cuentas de demostración de cada README.
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  closeSync, cpSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync,
  renameSync, rmSync, writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import path from "node:path";
import { setTimeout as esperar } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const ESTE_ARCHIVO = fileURLToPath(import.meta.url);
const RAIZ = path.resolve(path.dirname(ESTE_ARCHIVO), "../..");
const LOCAL = path.join(RAIZ, ".local");
const REGISTROS = path.join(LOCAL, "registros");
const PG = path.join(LOCAL, "postgres");
const PG_DATOS = path.join(PG, "datos");
const PG_PUERTO = 5440;
const PG_USUARIO = "portafolio";
const PG_VERSION = "16.10.0-beta.15";
const PORTAL = "http://localhost:8080";
const ESPERA_SALUD = 180_000;
// Canal por el que `detener` y `--fondo` hablan con el lanzador en marcha.
const CANAL = `\\\\.\\pipe\\portafolio-local-${huella(RAIZ.toLowerCase()).slice(0, 12)}`;
const NPM = path.join(path.dirname(process.execPath), "node_modules/npm/bin/npm-cli.js");

function huella(texto) {
  return createHash("sha256").update(texto).digest("hex");
}

// ---------------------------------------------------------------- Entorno

// Las apps reciben solo lo básico de Windows: así una variable de la terminal
// (DATABASE_URL, NODE_ENV, credenciales) no cambia cómo se comportan.
const PERMITIDAS = new Set(
  `ALLUSERSPROFILE APPDATA COMMONPROGRAMFILES COMMONPROGRAMFILES(X86) COMPUTERNAME COMSPEC
   HOMEDRIVE HOMEPATH HTTP_PROXY HTTPS_PROXY LOCALAPPDATA NODE_EXTRA_CA_CERTS NO_PROXY
   NUMBER_OF_PROCESSORS OS PATH PATHEXT PROCESSOR_ARCHITECTURE PROGRAMDATA PROGRAMFILES
   PROGRAMFILES(X86) PROGRAMW6432 PUBLIC SSL_CERT_FILE SYSTEMDRIVE SYSTEMROOT TEMP TMP
   USERNAME USERPROFILE WINDIR`.split(/\s+/),
);
const ENTORNO = Object.fromEntries(
  Object.entries(process.env).filter(([nombre]) => PERMITIDAS.has(nombre.toUpperCase())),
);

function leerClaves() {
  const archivo = path.join(LOCAL, "claves.json");
  const guardadas = existsSync(archivo) ? JSON.parse(readFileSync(archivo, "utf8")) : {};
  if (!guardadas.postgres && existsSync(PG_DATOS)) {
    throw new Error("Falta .local/claves.json, pero la base ya existe. Recupera ese archivo o borra .local/postgres/datos para empezar de cero.");
  }
  const nombres = [
    "postgres", "taskflowAcceso", "taskflowRenovacion", "reservaya", "tiendanova",
    "tiendanovaAdmin", "snake", "interrogatorio", "interrogatorioAdmin", "labsPanel",
  ];
  const faltan = nombres.filter((nombre) => !guardadas[nombre]);
  for (const nombre of faltan) guardadas[nombre] = randomBytes(24).toString("hex");
  if (faltan.length) writeFileSync(archivo, `${JSON.stringify(guardadas, null, 2)}\n`);
  return guardadas;
}

// ---------------------------------------------------------------- Apps

const enApp = (...partes) => path.join(RAIZ, ...partes);
const enDatos = (app, archivo) => path.join(LOCAL, "datos", app, archivo);
const python = (app) => path.join(LOCAL, "python", app, "Scripts", "python.exe");
const origen = (app) => `http://localhost:${APPS[app].puerto}`;
const base = (app, claves) =>
  `postgresql://${PG_USUARIO}:${claves.postgres}@127.0.0.1:${PG_PUERTO}/${app}`;
const conPrisma = (app, claves) => `${base(app, claves)}?schema=public&connection_limit=5`;
const prisma = (...argumentos) => [process.execPath, "node_modules/prisma/build/index.js", ...argumentos];
const soloLocal = pathToFileURL(path.join(path.dirname(ESTE_ARCHIVO), "solo-local.mjs")).href;
const uvicorn = (app, fabrica, ...extra) => [
  python(app), "-m", "uvicorn", fabrica, ...extra, "--host", "127.0.0.1", "--port", String(APPS[app].puerto),
];

const APPS = {
  taskflow: {
    puerto: 4101,
    salud: "/api/health",
    postgres: true,
    carpeta: enApp("taskflow"),
    entorno: (c) => ({
      DATABASE_URL: conPrisma("taskflow", c),
      ACCESS_TOKEN_SECRET: c.taskflowAcceso,
      REFRESH_TOKEN_SECRET: c.taskflowRenovacion,
      APP_ORIGIN: origen("taskflow"),
      PORT: "4101",
    }),
    async preparar(correr) {
      await instalarNpm(correr, this.carpeta);
      await correr("Cliente de la base", prisma("generate"));
      await correr("Migraciones", prisma("migrate", "deploy"));
      await correr("Datos ficticios", [process.execPath, "prisma/seed.js"]);
      await correr("Compilación", npm("run", "build"));
    },
    iniciar: () => [process.execPath, "--import", soloLocal, "server/index.js"],
  },
  reservaya: {
    puerto: 4102,
    salud: "/api/health",
    postgres: true,
    carpeta: enApp("reservaya", "backend"),
    entorno: (c) => ({
      DATABASE_URL: base("reservaya", c),
      JWT_SECRET: c.reservaya,
      COOKIE_SECURE: "false",
      // Cuentas locales publicadas en reservaya/README.md.
      DEMO_PASSWORD: "CanchaDemo2026",
      ADMIN_EMAIL: "admin@reservaya.test",
      ADMIN_PASSWORD: "AdminDemo2026",
    }),
    async preparar(correr) {
      const web = enApp("reservaya", "frontend");
      await instalarNpm(correr, web);
      await correr("Compilación", npm("run", "build"), { cwd: web });
      const publica = path.join(this.carpeta, "public"); // ignorada por git
      rmSync(publica, { recursive: true, force: true });
      cpSync(path.join(web, "dist"), publica, { recursive: true });
      await instalarPython(correr, "reservaya", this.carpeta);
      await correr("Migraciones", [python("reservaya"), "-m", "alembic", "upgrade", "head"]);
      await correr("Datos ficticios", [python("reservaya"), "-m", "app.seed"]);
    },
    iniciar: () => uvicorn("reservaya", "app.main:create_app", "--factory"),
  },
  tiendanova: {
    puerto: 4103,
    salud: "/health",
    postgres: true,
    carpeta: enApp("tiendanova"),
    entorno: (c) => ({
      DATABASE_URL: conPrisma("tiendanova", c),
      DIRECT_URL: conPrisma("tiendanova", c),
      AUTH_SECRET: c.tiendanova,
      AUTH_URL: origen("tiendanova"),
      AUTH_TRUST_HOST: "true",
      NEXT_TELEMETRY_DISABLED: "1",
      PORT: "4103",
    }),
    async preparar(correr, claves) {
      await instalarNpm(correr, this.carpeta);
      await correr("Compilación", npm("run", "build")); // incluye prisma generate
      await correr("Migraciones", prisma("migrate", "deploy"));
      await correr("Datos ficticios", npm("run", "db:seed"), {
        env: { SEED_ADMIN_EMAIL: "admin@example.test", SEED_ADMIN_PASSWORD: claves.tiendanovaAdmin },
      });
    },
    iniciar: () => [process.execPath, "scripts/start.mjs"],
  },
  snake: {
    puerto: 4104,
    salud: "/api/health",
    postgres: true,
    carpeta: enApp("snake"),
    entorno: (c) => ({
      DATABASE_URL: conPrisma("snake", c),
      ACCESS_SECRET: c.snake,
      WEB_ORIGIN: origen("snake"),
      PORT: "4104",
      // Cuenta de moderación solo para este computador.
      ADMIN_USUARIO: "Guardaparque",
      ADMIN_CLAVE: "matorral-local-2026",
    }),
    async preparar(correr) {
      await instalarNpm(correr, this.carpeta);
      await correr("Cliente de la base", prisma("generate"));
      await correr("Migraciones", prisma("migrate", "deploy"));
      await correr("Datos ficticios", npm("run", "db:ejemplo"));
      await correr("Compilación", npm("run", "build"));
    },
    // Solo en modo producción el servidor entrega también la interfaz.
    iniciar: () => [process.execPath, "--import", soloLocal, "--import", "tsx", "server/index.ts"],
    alIniciar: { NODE_ENV: "production" },
  },
  interrogatorio: {
    puerto: 4105,
    salud: "/health",
    carpeta: enApp("interrogatorio", "backend"),
    entorno: (c) => ({
      DATABASE_URL: `sqlite:///${enDatos("interrogatorio", "interrogatorio.db").replaceAll("\\", "/")}`,
      JWT_SECRET: c.interrogatorio,
      ADMIN_CLAVE: c.interrogatorioAdmin,
      CORS_ORIGINS: origen("interrogatorio"),
      STATIC_DIR: enApp("interrogatorio", "frontend", "dist"),
    }),
    async preparar(correr) {
      const web = enApp("interrogatorio", "frontend");
      await instalarNpm(correr, web);
      await correr("Compilación", npm("run", "build"), { cwd: web, env: { VITE_API_URL: "" } });
      await instalarPython(correr, "interrogatorio", this.carpeta);
    },
    iniciar: () => uvicorn("interrogatorio", "app.main:app"),
  },
  bodeganet: {
    puerto: 4106,
    salud: "/health",
    carpeta: path.join(LOCAL, "bodeganet"),
    entorno: () => ({
      SQLITE_RUTA: enDatos("bodeganet", "bodeganet.db"),
      DOTNET_ROOT: buscarDotnet(),
      DOTNET_CLI_TELEMETRY_OPTOUT: "1",
      DOTNET_NOLOGO: "1",
    }),
    async preparar(correr) {
      // Sin procesos de compilación residentes: ocuparían memoria después.
      await correr("Compilación", [
        path.join(buscarDotnet(), "dotnet.exe"), "publish", "src/BodegaNet/BodegaNet.csproj",
        "-c", "Release", "-o", this.carpeta, "-nodeReuse:false",
        "-p:UseAppHost=false", "-p:UseSharedCompilation=false",
      ], { cwd: enApp("bodeganet") });
    },
    iniciar: () => [
      path.join(buscarDotnet(), "dotnet.exe"), "BodegaNet.dll", "--urls", "http://127.0.0.1:4106",
    ],
  },
  flota: {
    puerto: 4107,
    salud: "/salud",
    carpeta: enApp("flota"),
    entorno: () => ({
      RENTACAR_DEMO: "1",
      EMAIL_ENABLED: "0",
      HOST: "127.0.0.1",
      PORT: "4107",
      APP_URL: origen("flota"),
      DB_PATH: enDatos("flota", "flota.db"),
      TZ: "America/Santiago",
    }),
    async preparar(correr) {
      await instalarNpm(correr, this.carpeta);
    },
    iniciar: () => [process.execPath, "server.js"],
  },
  modernizador: {
    puerto: 4109,
    salud: "/health",
    carpeta: path.join(LOCAL, "modernizador"),
    entorno: () => ({
      DOTNET_ROOT: buscarDotnet(),
      DOTNET_CLI_TELEMETRY_OPTOUT: "1",
      DOTNET_NOLOGO: "1",
    }),
    async preparar(correr) {
      const dotnet = path.join(buscarDotnet(), "dotnet.exe");
      const opciones = ["-c", "Release", "-nodeReuse:false", "-p:UseSharedCompilation=false"];
      // Primero el motor antiguo: la página usa sus DLL ya compilados.
      await correr("Motor antiguo", [dotnet, "build", "antiguo/motor/OpenCBS.Engine.csproj", ...opciones], { cwd: enApp("modernizador") });
      await correr("Compilación", [dotnet, "publish", "web/Web.csproj", "-o", this.carpeta, "-p:UseAppHost=false", ...opciones], { cwd: enApp("modernizador") });
    },
    iniciar: () => [
      path.join(buscarDotnet(), "dotnet.exe"), "Modernizador.Web.dll", "--urls", "http://127.0.0.1:4109",
    ],
  },
  labs: {
    puerto: 4108,
    salud: "/health",
    carpeta: enApp("labs"),
    entorno: (c) => ({
      LABS_DB: enDatos("labs", "labs.db"),
      LABS_GUEST_MODE: "on",
      ANALITICA_GEO: "off",
      PANEL_CLAVE: c.labsPanel,
      PORTAL_URL: PORTAL,
      PANEL_ORIGENES: PORTAL,
    }),
    async preparar(correr) {
      await instalarPython(correr, "labs", this.carpeta);
    },
    iniciar: () => uvicorn("labs", "app.main:create_app", "--factory"),
  },
};

function entornoDe(app, claves) {
  return { ...ENTORNO, PYTHONUTF8: "1", PYTHONUNBUFFERED: "1", ...APPS[app].entorno(claves) };
}

function buscarDotnet() {
  const carpetas = [
    process.env.DOTNET_ROOT,
    path.join(process.env.LOCALAPPDATA ?? "", "CodexTools", "dotnet-bodeganet"),
    path.join(process.env.ProgramFiles ?? "", "dotnet"),
  ];
  const encontrada = carpetas.find((carpeta) => {
    const sdk = carpeta && path.join(carpeta, "sdk");
    return sdk && existsSync(sdk) && readdirSync(sdk).some((version) => version.startsWith("10."));
  });
  if (!encontrada) throw new Error("BodegaNet y Modernizador necesitan el SDK de .NET 10. Instálalo o indica su carpeta en DOTNET_ROOT.");
  return encontrada;
}

// ---------------------------------------------------------------- Procesos

const npm = (...argumentos) => [process.execPath, NPM, ...argumentos];

/** Ejecuta un comando hasta el final. Rechaza con las últimas líneas si falla. */
function ejecutar([programa, ...argumentos], { cwd = RAIZ, env = ENTORNO, registro } = {}) {
  return new Promise((resolver, rechazar) => {
    const salida = registro ? openSync(registro, "a") : "ignore";
    const proceso = spawn(programa, argumentos, { cwd, env, stdio: ["ignore", salida, salida], windowsHide: true });
    const cerrar = () => registro && closeSync(salida);
    proceso.once("error", (error) => {
      cerrar();
      rechazar(error);
    });
    proceso.once("exit", (codigo) => {
      cerrar();
      if (codigo === 0) return resolver();
      const detalle = registro ? `\n${ultimasLineas(registro)}\nRegistro: ${registro}` : "";
      rechazar(new Error(`El comando terminó con código ${codigo}.${detalle}`));
    });
  });
}

function ultimasLineas(archivo, cantidad = 15) {
  if (!existsSync(archivo)) return "";
  return readFileSync(archivo, "utf8").trimEnd().split(/\r?\n/).slice(-cantidad).map((l) => `    ${l}`).join("\n");
}

const matar = (pid) => ejecutar(["taskkill", "/pid", String(pid), "/t", "/f"]).catch(() => {});

function puertoOcupado(puerto) {
  return new Promise((resolver) => {
    const conexion = net.connect({ host: "127.0.0.1", port: puerto });
    const responder = (ocupado) => {
      conexion.destroy();
      resolver(ocupado);
    };
    conexion.once("connect", () => responder(true));
    conexion.once("error", () => responder(false));
    conexion.setTimeout(2000, () => responder(false));
  });
}

// ---------------------------------------------------------------- Preparación

/** `npm ci` solo si cambió el package-lock.json: la marca vive en node_modules. */
async function instalarNpm(correr, carpeta) {
  const marca = path.join(carpeta, "node_modules", ".portafolio-local");
  const actual = huella(readFileSync(path.join(carpeta, "package-lock.json")));
  if (existsSync(marca) && readFileSync(marca, "utf8") === actual) return;
  await correr("Dependencias", npm("ci", "--no-audit", "--no-fund", "--prefer-offline"), { cwd: carpeta });
  mkdirSync(path.dirname(marca), { recursive: true });
  writeFileSync(marca, actual);
}

async function instalarPython(correr, app, carpeta) {
  const entorno = path.join(LOCAL, "python", app);
  const requisitos = path.join(carpeta, "requirements.txt");
  const marca = path.join(entorno, ".portafolio-local");
  const actual = huella(readFileSync(requisitos));
  if (existsSync(marca) && readFileSync(marca, "utf8") === actual) return;
  if (!existsSync(python(app))) {
    await correr("Entorno de Python", ["py", "-3.12", "-m", "venv", entorno])
      .catch(() => correr("Entorno de Python", ["python", "-m", "venv", entorno]));
  }
  await correr("Dependencias de Python", [
    python(app), "-m", "pip", "install", "--disable-pip-version-check", "--no-input", "-r", requisitos,
  ]);
  writeFileSync(marca, actual);
}

async function preparar(apps) {
  mkdirSync(REGISTROS, { recursive: true });
  const claves = leerClaves();
  const fallidas = [];
  let iniciePostgres = false;
  try {
    if (apps.some((app) => APPS[app].postgres)) {
      await prepararPostgres(claves);
      iniciePostgres = await iniciarPostgres();
      await crearBases(apps.filter((app) => APPS[app].postgres), claves);
    }
    // De a una: instalar y compilar varias a la vez agota la memoria.
    for (const app of apps) {
      console.log(`\n${app}`);
      if (await puertoOcupado(APPS[app].puerto)) {
        console.log(`  Omitida: el puerto ${APPS[app].puerto} está en uso. Ejecuta «detener» antes de preparar.`);
        fallidas.push(app);
        continue;
      }
      const registro = path.join(REGISTROS, `preparar-${app}.log`);
      writeFileSync(registro, "");
      const correr = async (paso, comando, { cwd = APPS[app].carpeta, env } = {}) => {
        const inicio = Date.now();
        await ejecutar(comando, { cwd, env: { ...entornoDe(app, claves), ...env }, registro });
        console.log(`  ${paso}: listo en ${Math.round((Date.now() - inicio) / 1000)} s`);
      };
      try {
        await APPS[app].preparar(correr, claves);
      } catch (error) {
        console.error(`  Falló: ${error.message}`);
        fallidas.push(app);
      }
    }
  } finally {
    // Si entretanto se abrió un lanzador, PostgreSQL ahora es suyo.
    if (iniciePostgres && !(await hablar("estado"))) await detenerPostgres();
  }
  console.log(fallidas.length ? `\nNo se prepararon: ${fallidas.join(", ")}` : "\nTodo preparado.");
  process.exitCode = fallidas.length ? 1 : 0;
}

// ---------------------------------------------------------------- PostgreSQL

// Se usan los programas del paquete npm `embedded-postgres` y no su clase: en
// Windows, su `stop()` mata el proceso, y pg_ctl lo cierra en orden.
const programaPg = (nombre) =>
  path.join(PG, "node_modules/@embedded-postgres/windows-x64/native/bin", `${nombre}.exe`);

async function prepararPostgres(claves) {
  console.log("PostgreSQL");
  const registro = path.join(REGISTROS, "preparar-postgres.log");
  writeFileSync(registro, "");
  if (!existsSync(programaPg("pg_ctl")) || !existsSync(path.join(PG, "node_modules/pg"))) {
    mkdirSync(PG, { recursive: true });
    writeFileSync(path.join(PG, "package.json"), `${JSON.stringify({
      private: true,
      dependencies: { "embedded-postgres": PG_VERSION },
    }, null, 2)}\n`);
    await ejecutar(npm("install", "--no-audit", "--no-fund", "--prefer-offline"), { cwd: PG, registro });
    console.log(`  Programa instalado (${PG_VERSION})`);
  }
  if (!existsSync(PG_DATOS)) {
    // Se crea aparte y se renombra al final: una interrupción no deja una base a medias.
    const nueva = path.join(PG, "datos-nuevos");
    const clave = path.join(PG, "clave.tmp");
    rmSync(nueva, { recursive: true, force: true });
    writeFileSync(clave, `${claves.postgres}\n`);
    try {
      await ejecutar([
        programaPg("initdb"), `--pgdata=${nueva}`, `--username=${PG_USUARIO}`, `--pwfile=${clave}`,
        "--auth=scram-sha-256", "--encoding=UTF8", "--locale=C",
      ], { registro });
    } finally {
      rmSync(clave, { force: true });
    }
    renameSync(nueva, PG_DATOS);
    console.log("  Servidor creado");
  }
}

const postgresActivo = () =>
  ejecutar([programaPg("pg_ctl"), "status", "-D", PG_DATOS]).then(() => true, () => false);

/** Devuelve true si lo inició y false si ya estaba en marcha. */
async function iniciarPostgres() {
  if (!existsSync(PG_DATOS)) throw new Error("Falta la base de datos. Ejecuta antes «preparar».");
  if (await postgresActivo()) return false;
  const registro = path.join(REGISTROS, "postgres.log");
  rmSync(registro, { force: true });
  const opciones = [
    `-p ${PG_PUERTO}`, "-c listen_addresses=127.0.0.1", "-c max_connections=60",
    "-c shared_buffers=64MB", "-c timezone=UTC",
  ].join(" ");
  await ejecutar([programaPg("pg_ctl"), "start", "-D", PG_DATOS, "-l", registro, "-w", "-t", "90", "-o", opciones])
    .catch(() => {
      throw new Error(`PostgreSQL no inició en el puerto ${PG_PUERTO}.\n${ultimasLineas(registro)}`);
    });
  return true;
}

const detenerPostgres = () =>
  ejecutar([programaPg("pg_ctl"), "stop", "-D", PG_DATOS, "-m", "fast", "-w", "-t", "60"]);

async function crearBases(apps, claves) {
  const { Client } = createRequire(path.join(PG, "package.json"))("pg");
  const cliente = new Client({ connectionString: base("postgres", claves) });
  await cliente.connect();
  try {
    for (const app of apps) {
      const { rowCount } = await cliente.query("SELECT 1 FROM pg_database WHERE datname = $1", [app]);
      if (rowCount) continue;
      await cliente.query(`CREATE DATABASE ${cliente.escapeIdentifier(app)}`);
      console.log(`  Base ${app} creada`);
    }
  } finally {
    await cliente.end();
  }
}

// ---------------------------------------------------------------- Salud

async function consultarSalud(app) {
  try {
    const respuesta = await fetch(`${origen(app)}${APPS[app].salud}`, { signal: AbortSignal.timeout(8000) });
    await respuesta.arrayBuffer();
    return { codigo: respuesta.status, cors: respuesta.headers.get("access-control-allow-origin") };
  } catch {
    return { codigo: null };
  }
}

function mostrarTabla(filas) {
  console.log(`\n${"App".padEnd(16)}${"Dirección".padEnd(24)}Estado`);
  for (const [app, estado] of filas) console.log(`${app.padEnd(16)}${origen(app).padEnd(24)}${estado}`);
}

async function mostrarEstado(apps) {
  const filas = await Promise.all(apps.map(async (app) => {
    const { codigo, cors } = await consultarSalud(app);
    if (codigo === null) return [app, "no responde", false];
    const visible = cors === "*" ? "visible para el portal" : "sin Access-Control-Allow-Origin: *";
    return [app, `${codigo} en ${APPS[app].salud}, ${visible}`, codigo === 200];
  }));
  mostrarTabla(filas);
  process.exitCode = filas.every(([, , bien]) => bien) ? 0 : 1;
}

// ---------------------------------------------------------------- Lanzador

/** Envía una orden al lanzador en marcha. Devuelve null si no hay ninguno. */
function hablar(orden) {
  return new Promise((resolver) => {
    let texto = "";
    const conexion = net.connect(CANAL, () => conexion.write(orden));
    conexion.setEncoding("utf8");
    conexion.on("data", (parte) => (texto += parte));
    conexion.once("error", () => resolver(null));
    conexion.once("close", () => {
      try {
        resolver(JSON.parse(texto));
      } catch {
        resolver(null);
      }
    });
  });
}

async function levantar(apps) {
  mkdirSync(REGISTROS, { recursive: true });
  const claves = leerClaves();
  const estados = Object.fromEntries(apps.map((app) => [app, "en espera"]));
  const procesos = new Map();
  let listo = false;
  let cierre = null;

  const cerrar = () => (cierre ??= (async () => {
    console.log("\nDeteniendo las apps…");
    await Promise.all([...procesos.values()].map((proceso) => matar(proceso.pid)));
    if (existsSync(PG_DATOS) && (await postgresActivo())) await detenerPostgres();
    console.log("Todo detenido.");
  })());
  const terminar = () => cerrar().then(() => process.exit(0), (error) => {
    console.error(error.message);
    process.exit(1);
  });

  const canal = net.createServer((conexion) => {
    conexion.on("error", () => {});
    conexion.once("data", async (orden) => {
      if (String(orden) === "detener") {
        const error = await cerrar().then(() => null, (e) => e.message);
        conexion.end(JSON.stringify({ error }), () => process.exit(error ? 1 : 0));
      } else {
        conexion.end(JSON.stringify({ listo, estados }));
      }
    });
  });
  await new Promise((resolver, rechazar) => {
    canal.once("error", (error) => rechazar(
      error.code === "EADDRINUSE" ? new Error("Ya hay un lanzador en marcha. Usa «estado» o «detener».") : error,
    ));
    canal.listen(CANAL, resolver);
  });
  for (const senal of ["SIGINT", "SIGTERM", "SIGBREAK", "SIGHUP"]) process.on(senal, terminar);

  try {
    if (apps.some((app) => APPS[app].postgres)) {
      await iniciarPostgres();
      console.log(`PostgreSQL listo en 127.0.0.1:${PG_PUERTO}`);
    }
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }

  // De a una, para no saturar el equipo mientras cargan.
  for (const app of apps) {
    if (cierre) return;
    estados[app] = "iniciando";
    try {
      await iniciarApp(app);
      estados[app] = "lista";
    } catch (error) {
      estados[app] = `no inició: ${error.message.split("\n")[0]}`;
      console.error(`${app}: ${error.message}`);
      continue;
    }
    console.log(`${app}: lista`);
  }
  if (cierre) return;
  listo = true;
  mostrarTabla(Object.entries(estados));
  console.log("\nCtrl+C o «node scripts/local/levantar.mjs detener» para detener todo.");

  async function iniciarApp(app) {
    const { puerto, carpeta, iniciar, alIniciar } = APPS[app];
    if (await puertoOcupado(puerto)) throw new Error(`el puerto ${puerto} ya está en uso por otro programa.`);
    if (!existsSync(carpeta)) throw new Error("falta prepararla.");
    mkdirSync(path.join(LOCAL, "datos", app), { recursive: true });
    const registro = path.join(REGISTROS, `${app}.log`);
    const salida = openSync(registro, "w");
    const [programa, ...argumentos] = iniciar();
    const proceso = spawn(programa, argumentos, {
      cwd: carpeta,
      env: { ...entornoDe(app, claves), ...alIniciar },
      stdio: ["ignore", salida, salida],
      windowsHide: true,
    });
    closeSync(salida);
    let caida = null;
    const alCaer = (motivo) => {
      caida = motivo;
      procesos.delete(app);
      if (estados[app] !== "lista" || cierre) return;
      estados[app] = `se cerró (${motivo})`;
      console.error(`${app}: ${estados[app]}. Registro: ${registro}`);
    };
    proceso.once("error", (error) => alCaer(error.message));
    proceso.once("exit", (codigo) => alCaer(`código ${codigo}`));
    if (proceso.pid) procesos.set(app, proceso);

    const limite = Date.now() + ESPERA_SALUD;
    while (Date.now() < limite && !cierre) {
      if (caida) throw new Error(`se cerró al iniciar (${caida}). ¿Falta prepararla?\n${ultimasLineas(registro)}`);
      if ((await consultarSalud(app)).codigo === 200) return;
      await esperar(500);
    }
    if (!cierre) await matar(proceso.pid);
    throw new Error(`no respondió en ${ESPERA_SALUD / 1000} s.\n${ultimasLineas(registro)}`);
  }
}

async function levantarEnFondo(apps) {
  if (await hablar("estado")) throw new Error("Ya hay un lanzador en marcha. Usa «estado» o «detener».");
  mkdirSync(REGISTROS, { recursive: true });
  const registro = path.join(REGISTROS, "lanzador.log");
  const salida = openSync(registro, "w");
  const proceso = spawn(process.execPath, [ESTE_ARCHIVO, ...apps], {
    cwd: RAIZ,
    env: { ...ENTORNO, ...(process.env.DOTNET_ROOT && { DOTNET_ROOT: process.env.DOTNET_ROOT }) },
    detached: true,
    stdio: ["ignore", salida, salida],
    windowsHide: true,
  });
  closeSync(salida);
  let terminado = false;
  proceso.once("exit", () => (terminado = true));
  proceso.unref();
  console.log(`Iniciando en segundo plano (proceso ${proceso.pid})…`);
  for (;;) {
    await esperar(1000);
    if (terminado) throw new Error(`El lanzador se cerró.\n${ultimasLineas(registro)}`);
    const respuesta = await hablar("estado");
    if (!respuesta?.listo) continue;
    mostrarTabla(Object.entries(respuesta.estados));
    console.log("\nPara detener todo: node scripts/local/levantar.mjs detener");
    process.exitCode = Object.values(respuesta.estados).every((estado) => estado === "lista") ? 0 : 1;
    return;
  }
}

async function detener() {
  const respuesta = await hablar("detener");
  if (respuesta?.error) throw new Error(respuesta.error);
  if (respuesta) return console.log("Todo detenido.");
  // Sin lanzador (por ejemplo, si se mató desde el Administrador de tareas) puede
  // quedar PostgreSQL. Las apps no se tocan: ese puerto podría ser de otro programa.
  if (existsSync(PG_DATOS) && (await postgresActivo())) {
    await detenerPostgres();
    console.log("No había un lanzador en marcha. PostgreSQL detenido.");
  } else {
    console.log("No había nada en marcha.");
  }
  for (const [app, { puerto }] of Object.entries(APPS)) {
    if (await puertoOcupado(puerto)) {
      console.log(`El puerto ${puerto} (${app}) sigue en uso. Para ver qué proceso es: netstat -ano | findstr :${puerto}`);
    }
  }
}

// ---------------------------------------------------------------- Inicio

async function principal() {
  if (process.platform !== "win32") throw new Error("Este lanzador es solo para Windows.");
  const argumentos = process.argv.slice(2);
  const enFondo = argumentos.includes("--fondo");
  const palabras = argumentos.filter((argumento) => argumento !== "--fondo");
  const orden = ["preparar", "estado", "detener"].includes(palabras[0]) ? palabras.shift() : "levantar";
  const desconocidas = palabras.filter((palabra) => !Object.hasOwn(APPS, palabra));
  if (desconocidas.length) {
    throw new Error(`No conozco: ${desconocidas.join(", ")}. Apps: ${Object.keys(APPS).join(", ")}.`);
  }
  const apps = Object.keys(APPS).filter((app) => !palabras.length || palabras.includes(app));
  if (orden === "preparar") return preparar(apps);
  if (orden === "estado") return mostrarEstado(apps);
  if (orden === "detener") return detener();
  return enFondo ? levantarEnFondo(apps) : levantar(apps);
}

principal().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
