"use strict";

// Fuente única de datos para el catálogo (proyectos/).
// La portada (index.html) tiene su propio HTML estático: si cambias un
// proyecto aquí, revisa también su entrada en index.html.
window.PORTFOLIO_PROJECTS = [
  {
    id: "taskflow",
    name: "TaskFlow",
    type: "Gestión",
    stack: ["React", "Express", "Prisma", "PostgreSQL"],
    image: "taskflow-720.webp",
    live: "https://taskflow-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/",
    health: "https://taskflow-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/api/health",
    demo: "../taskflow/index.html#demo",
    featured: true,
    goal: "Organizar entregas y supervisar el trabajo de un equipo.",
    features:
      "Tableros, calendario, responsables, límites WIP, comentarios, actividad, SLA, notificaciones y permisos por miembro.",
    architecture:
      "React consume una API Express; Prisma persiste en PostgreSQL. Las transacciones serializan las modificaciones del tablero.",
    learning:
      "Consistencia de posiciones, concurrencia y autorización por pertenencia al tablero.",
  },
  {
    id: "reservaya",
    name: "ReservaYa",
    type: "Reservas",
    stack: ["React", "FastAPI", "SQLAlchemy", "PostgreSQL"],
    image: "reservaya-720.webp",
    live: "https://reservaya-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/",
    health: "https://reservaya-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/api/health",
    demo: "../reservaya/index.html#demo",
    featured: true,
    goal: "Reservar canchas sin asignar dos veces un mismo horario.",
    features:
      "Disponibilidad, tarifas punta, reservas, cancelación, comprobantes, horarios, mantenimiento y métricas de ocupación.",
    architecture:
      "React consulta FastAPI; SQLAlchemy y PostgreSQL protegen la ocupación con restricciones y bloqueos transaccionales.",
    learning:
      "Concurrencia entre reservas y mantenimiento; precios confirmados y fechas en America/Santiago.",
  },
  {
    id: "tiendanova",
    name: "TiendaNova",
    type: "Comercio",
    stack: ["Next.js", "React", "Prisma", "PostgreSQL"],
    image: "tiendanova-720.webp",
    live: "https://tiendanova-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/",
    health: "https://tiendanova-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/health",
    demo: "../tiendanova/index.html#demo",
    featured: true,
    goal: "Simular una compra manteniendo pedidos e inventario consistentes.",
    features:
      "Catálogo con variantes, carrito, cupones, checkout idempotente, pedidos, cancelaciones, devoluciones y administración de inventario.",
    architecture:
      "Next.js y Auth.js validan la sesión; Prisma ejecuta operaciones comerciales transaccionales.",
    learning:
      "Evitar compras repetidas, sobreventa y reposiciones dobles de inventario.",
  },
  {
    id: "snake",
    name: "Snake",
    type: "Juegos",
    stack: ["React", "TypeScript", "Express", "Prisma"],
    image: "snake-portada-720.webp",
    demo: "https://snake-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/",
    health: "https://snake-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/api/health",
    action: "Jugar Snake",
    featured: true,
    goal: "Demostrar un motor de juego reproducible y un ranking verificable.",
    features:
      "Modos de juego, desafío diario, logros, controles táctiles, pausa, progreso, PWA instalable y ranking con reproducción verificada.",
    architecture:
      "Un motor TypeScript comparte las reglas entre navegador y verificación de partidas en Express.",
    learning:
      "Estados, bucle de animación y validación del resultado en el servidor.",
  },
  {
    id: "interrogatorio",
    name: "Interrogatorio",
    type: "Juegos",
    stack: ["React", "FastAPI", "SQLAlchemy", "Python"],
    image: "interrogatorio-portada-720.webp",
    demo: "../interrogatorio/index.html#demo",
    live: "https://interrogatorio-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/",
    health: "https://interrogatorio-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/health",
    featured: true,
    goal: "Investigar misterios conectando testimonios y evidencias.",
    features:
      "Tres familias de casos, sospechosos, cronología, conexiones de evidencias, contradicciones, preguntas, notas, acusación y progreso persistente.",
    architecture:
      "React consume una API FastAPI; SQLAlchemy conserva el estado del caso y la demo del portal funciona en el navegador.",
    learning:
      "Separar la verdad del caso de la información pública y persistir el progreso.",
  },
  {
    id: "bodeganet",
    name: "BodegaNet",
    type: "Inventario",
    stack: ["C#", ".NET 10", "ASP.NET Core", "EF Core", "PostgreSQL"],
    image: "bodeganet-720.webp",
    ficha: "../bodeganet/",
    live: "https://bodeganet-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/",
    health: "https://bodeganet-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/health",
    featured: true,
    goal: "Controlar el inventario de varias bodegas con un kardex valorizado.",
    features:
      "Productos y bodegas, entradas, salidas, ajustes de conteo, traslados, alertas de reposición e historial por producto con exportación a CSV.",
    architecture:
      "ASP.NET Core con Razor Pages y minimal APIs; Entity Framework Core persiste en PostgreSQL (o SQLite en la demo) con migraciones y concurrencia optimista.",
    learning:
      "Que el stock nunca quede negativo con salidas simultáneas y que el costo promedio se recalcule bien en cada movimiento.",
  },
  {
    id: "flota",
    name: "Control de Flota",
    type: "Gestión de flota",
    stack: ["Node.js 24", "SQLite", "Docker", "Turnstile"],
    image: "flota-720.webp",
    ficha: "../casos/flota/",
    live: "https://flota-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/",
    health: "https://flota-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/salud",
    featured: true,
    goal: "Saber qué vehículo vence qué documento, cuánto cuesta cada uno y quién lo maneja.",
    features:
      "Vehículos, conductores, kilometraje, mantenciones, gastos por categoría, incidentes, alertas de permiso, SOAP, revisión técnica y seguro, y exportación a CSV.",
    architecture:
      "Node.js 24 sin framework con node:sqlite; sesiones con cookie HttpOnly, roles validados en el servidor, Turnstile contra bots y contenedor Docker. La demo usa una flota ficticia.",
    learning:
      "Calcular bien los vencimientos con fechas de Chile y mantener la app con una sola dependencia externa.",
  },
  {
    id: "laboratorio-ia",
    name: "Algoritmos de IA",
    type: "Inteligencia artificial",
    stack: ["JavaScript", "Canvas", "Minimax", "A*", "2-opt"],
    demo: "../laboratorio-ia/",
    code: "portal/laboratorio-ia",
    goal: "Ver en vivo cuánto trabaja un algoritmo para decidir.",
    features:
      "Gato contra minimax con y sin poda alfa-beta, A* contra búsqueda en anchura en un mapa con muros y rutas de reparto con vecino más cercano, 2-opt y reubicación, comparadas con el óptimo exacto.",
    architecture:
      "JavaScript sin dependencias que corre entero en el navegador; el mapa de rutas se dibuja en canvas.",
    learning:
      "Medir el trabajo de cada algoritmo (nodos, celdas, kilómetros) para que la comparación sea concreta.",
  },
  {
    id: "cloudops",
    name: "CloudOps",
    type: "Observabilidad",
    stack: ["FastAPI", "Python", "SQLite"],
    live: "https://labs-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/cloudops",
    health: "https://labs-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/health",
    code: "labs",
    goal: "Inspeccionar respuestas y latencias reales de los servicios del portafolio.",
    features:
      "Comprobaciones controladas, historial persistente, incidentes, alertas y límites de frecuencia.",
    architecture:
      "FastAPI consulta destinos definidos en el servidor y registra observaciones e incidentes en SQLite.",
    learning:
      "Distinguir una observación puntual del uptime continuo y declarar datos no disponibles.",
  },
  {
    id: "datalab",
    name: "DataLab",
    type: "Datos",
    stack: ["FastAPI", "Python", "SQLite"],
    live: "https://labs-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/datalab",
    health: "https://labs-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/health",
    code: "labs",
    goal: "Limpiar archivos tabulares y explorar su calidad antes de usarlos.",
    features:
      "CSV/XLSX, validación, duplicados, incompletos, agregaciones, visualizaciones y exportación segura.",
    architecture:
      "Ingesta acotada en Python, almacenamiento SQLite y visualización web sin ejecutar contenido de usuario.",
    learning:
      "Procesamiento reproducible, límites de archivos y protección frente a fórmulas.",
  },
  {
    id: "docflow",
    name: "DocFlow",
    type: "Documentos",
    stack: ["FastAPI", "Python", "SQLite"],
    live: "https://labs-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/docflow",
    health: "https://labs-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/health",
    code: "labs",
    goal: "Extraer y revisar facturas ficticias con trazabilidad.",
    features:
      "Extracción local de texto y PDF, OCR de imágenes, validación, duplicados, estados, revisión humana, auditoría y API de consulta.",
    architecture:
      "Reglas deterministas y SQLite separan extracción, validación y decisiones humanas.",
    learning:
      "Conservar datos ausentes y exigir revisión humana antes de aprobar.",
  },
];
