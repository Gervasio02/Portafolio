"use strict";

// Registro único de las apps publicadas en Azure Container Apps.
// Lo usan despertar.js (portada, catálogo y fichas), cargando/ (pantalla de
// espera) y estado/ (página de estado). Si cambias una URL, cámbiala aquí.
// La pantalla de carga solo redirige a direcciones de esta lista, así nadie
// puede usarla para mandar a un visitante a otro sitio.

(() => {
  const azure = (nombre) =>
    `https://${nombre}-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io`;

  const apps = {
    taskflow: {
      nombre: "TaskFlow",
      tipo: "Gestión de equipos",
      url: `${azure("taskflow")}/`,
      salud: `${azure("taskflow")}/api/health`,
      stack: "React · Express · Prisma · PostgreSQL",
      datos: [
        "Las tarjetas se reordenan dentro de una transacción en PostgreSQL.",
        "Los permisos (dueño, editor, lector) se validan en la API, no en la pantalla.",
        "La API tiene 96 % de cobertura de pruebas con Jest.",
      ],
    },
    bodeganet: {
      nombre: "BodegaNet",
      tipo: "Inventario · .NET",
      url: `${azure("bodeganet")}/`,
      salud: `${azure("bodeganet")}/health`,
      stack: "C# · ASP.NET Core · EF Core · PostgreSQL",
      datos: [
        "El stock nunca queda negativo: concurrencia optimista con reintentos.",
        "Una prueba lanza 10 salidas simultáneas sobre 10 unidades.",
        "El kardex calcula el costo promedio en cada movimiento.",
      ],
    },
    modernizador: {
      nombre: "Modernizador",
      tipo: "Migración de sistemas · .NET",
      url: `${azure("modernizador")}/`,
      salud: `${azure("modernizador")}/health`,
      stack: "C# · .NET 10 · ASP.NET Core · .NET Framework 4.0",
      datos: [
        "Calcula cada crédito con el programa antiguo y con el nuevo, y compara cuota por cuota.",
        "Los resultados correctos los graba el programa antiguo en Windows, no la IA.",
        "El cálculo de cuotas es menos del 1 % de un programa de 232.000 líneas.",
      ],
    },
    flota: {
      nombre: "Rentacar",
      tipo: "Arriendo y venta de autos",
      url: `${azure("flota")}/`,
      salud: `${azure("flota")}/salud`,
      stack: "Node.js 24 · SQLite · Docker",
      datos: [
        "El cliente cotiza por fechas y comuna; la empresa coordina la entrega.",
        "Trae usuarios de ejemplo: un administrador y dos clientes.",
        "Usa el SQLite integrado de Node.js: una sola dependencia externa.",
      ],
    },
    reservaya: {
      nombre: "ReservaYa",
      tipo: "Reservas",
      url: `${azure("reservaya")}/`,
      salud: `${azure("reservaya")}/api/health`,
      stack: "React · FastAPI · SQLAlchemy · PostgreSQL",
      datos: [
        "Una restricción en la base impide que dos personas tomen el mismo turno.",
        "Las tarifas cambian según el horario y la zona horaria de Chile.",
        "El backend tiene 97 % de cobertura con pytest.",
      ],
    },
    tiendanova: {
      nombre: "TiendaNova",
      tipo: "Comercio electrónico",
      url: `${azure("tiendanova")}/`,
      salud: `${azure("tiendanova")}/health`,
      stack: "Next.js · Auth.js · Prisma · PostgreSQL",
      datos: [
        "El checkout es idempotente: un doble clic en «pagar» cobra una sola vez.",
        "El stock se descuenta en la misma transacción que el pedido.",
        "Los flujos de compra se prueban de punta a punta con Playwright.",
      ],
    },
    snake: {
      nombre: "Snake",
      tipo: "Juego",
      url: `${azure("snake")}/`,
      salud: `${azure("snake")}/api/health`,
      stack: "React · TypeScript · Express · Prisma",
      datos: [
        "El navegador no manda el puntaje: manda la partida completa.",
        "El servidor vuelve a jugarla con el mismo motor antes de guardarla.",
        "Se puede instalar en el teléfono como app.",
      ],
    },
    interrogatorio: {
      nombre: "Interrogatorio",
      tipo: "Juego de deducción",
      url: `${azure("interrogatorio")}/`,
      salud: `${azure("interrogatorio")}/health`,
      stack: "React · FastAPI · SQLAlchemy",
      datos: [
        "Cada caso se genera en el servidor a partir de una semilla.",
        "La API solo entrega lo que el jugador ya descubrió.",
        "El backend tiene 319 pruebas automatizadas.",
      ],
    },
    datalab: {
      nombre: "DataLab",
      tipo: "Herramienta",
      url: `${azure("labs")}/datalab`,
      salud: `${azure("labs")}/health`,
      stack: "FastAPI · Python",
      datos: [
        "Muestra la planilla como llegó y como queda, y explica cada celda dudosa.",
        "Cada visitante recibe una sesión aislada que se borra a las 24 horas.",
      ],
    },
    docflow: {
      nombre: "DocFlow",
      tipo: "Herramienta",
      url: `${azure("labs")}/docflow`,
      salud: `${azure("labs")}/health`,
      stack: "FastAPI · Python · OCR",
      datos: [
        "Extrae datos de facturas ficticias en texto, PDF u OCR.",
        "Nada se aprueba sin revisión humana.",
      ],
    },
    cloudops: {
      nombre: "CloudOps",
      tipo: "Herramienta",
      url: `${azure("labs")}/cloudops`,
      salud: `${azure("labs")}/health`,
      stack: "FastAPI · Python",
      datos: [
        "Mide si las apps del portafolio responden y cuánto tardan.",
        "Registra incidentes y alertas por servicio.",
      ],
    },
  };

  // Devuelve el id de la app a la que apunta un enlace, o null.
  const idDeEnlace = (href) => {
    let url;
    try {
      url = new URL(href, location.href);
    } catch {
      return null;
    }
    for (const [id, app] of Object.entries(apps)) {
      const destino = new URL(app.url);
      if (url.origin !== destino.origin) continue;
      // labs sirve tres herramientas: se distinguen por la ruta.
      if (destino.pathname !== "/" && !url.pathname.startsWith(destino.pathname)) continue;
      return id;
    }
    return null;
  };

  // Servicio al que pertenece una ruta de salud («labs» para las tres herramientas).
  const servicioDe = (salud) => new URL(salud).hostname.split("-gervasio")[0];

  // Pregunta a una ruta de salud si la app está atendiendo. Devuelve true solo
  // si contesta bien (2xx). Si la app no permite leer su respuesta desde este
  // sitio (sin CORS), basta con que conteste: es lo máximo que se puede saber.
  // Sin conexión, rechaza igual que fetch.
  const comprobar = async (salud, signal) => {
    const opciones = { cache: "no-store", credentials: "omit", signal };
    try {
      return (await fetch(salud, opciones)).ok;
    } catch (error) {
      if (signal?.aborted) throw error;
      await fetch(salud, { ...opciones, mode: "no-cors" });
      return true;
    }
  };

  // API pública de labs: contacto, disponibilidad y métricas.
  const api = azure("labs");

  window.APPS_PORTAFOLIO = Object.freeze({ apps, idDeEnlace, servicioDe, comprobar, api });
})();
