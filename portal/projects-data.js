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
      "Tableros, calendario, responsables, límites WIP, comentarios, actividad, SLA, notificaciones, permisos por miembro y administración de cuentas. Cada visitante recibe una copia privada.",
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
    image: "reservaya-cancha-720.webp",
    live: "https://reservaya-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/",
    health: "https://reservaya-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/api/health",
    demo: "../reservaya/index.html#demo",
    featured: true,
    goal: "Reservar canchas sin asignar dos veces un mismo horario.",
    features:
      "Canchas libres por hora, tarifas punta, reservas, cancelación, comprobantes, reservas por teléfono, horarios, cierres, cuentas y resumen con descarga CSV. La demo abre un recinto privado, sin cuenta.",
    architecture:
      "React consulta FastAPI; SQLAlchemy y PostgreSQL protegen la ocupación con restricciones y bloqueos transaccionales.",
    learning:
      "Concurrencia entre reservas y mantenimiento; precios confirmados y fechas en America/Santiago.",
  },
  {
    id: "sellito",
    name: "Sellito",
    type: "Fidelización",
    stack: ["JavaScript", "Cloudflare Workers", "D1", "Web Push"],
    image: "sellito-720.webp",
    live: "https://sellito.gervasio.sbs/demo",
    ficha: "../casos/sellito/",
    nota: "Siempre encendida en Cloudflare, con datos inventados y código privado",
    privado: true,
    featured: true,
    goal: "Que los clientes de una barbería vuelvan, con una tarjeta de sellos en su celular.",
    features:
      "QR propio por local, tarjeta de dos caras que el cliente personaliza, aprobación desde el panel o con PIN, premios de un solo uso, recordatorio a las dos semanas, afiche para imprimir, respaldo en CSV y administración de locales.",
    architecture:
      "JavaScript sin framework ni compilación. La misma API corre en Cloudflare con D1 y en Node.js 24 con SQLite. Una tarea programada envía los recordatorios.",
    learning:
      "Un QR a la vista de todos no puede dar nada por sí solo: apenas inicia un pedido que aprueba el dueño.",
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
      "Mesa a escala para probar si los productos caben, catálogo con variantes, carrito, cupones, checkout idempotente, pedidos, cancelaciones y devoluciones. Panel del dueño con ventas, clientes, despacho, historial de stock y exportación a CSV.",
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
      "Modos de juego, desafío diario, logros, controles táctiles, pausa, progreso, PWA instalable, ranking verificado con la repetición de cada partida y panel de moderación.",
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
      "Casos con una sola solución, sospechosos, cotejo de pruebas, preguntas, notas, acusación, progreso guardado y administración de expedientes.",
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
      "Productos y bodegas, entradas, salidas, ajustes de conteo, traslados, alertas de reposición e historial por producto con exportación a CSV, administración de usuarios y roles, y registro de actividad.",
    architecture:
      "ASP.NET Core con Razor Pages y minimal APIs; Entity Framework Core persiste en PostgreSQL con migraciones y concurrencia optimista; la demo da a cada visitante una copia SQLite privada.",
    learning:
      "Que el stock nunca quede negativo con salidas simultáneas y que el costo promedio se recalcule bien en cada movimiento.",
  },
  {
    id: "flota",
    name: "Rentacar",
    type: "Arriendo y venta de autos",
    stack: ["Node.js 24", "SQLite", "Three.js", "Docker"],
    image: "rentacar-720.webp",
    ficha: "../casos/flota/",
    live: "https://flota-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/",
    health: "https://flota-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/salud",
    featured: true,
    goal: "Arrendar o vender un auto en línea y mantener al día la flota que lo hace posible.",
    features:
      "Catálogo con búsqueda, cotización por fechas y comuna, pago simulado, comprobante, cuenta del cliente, publicaciones, pedidos, entregas, soporte, mantenciones, gastos y alertas de documentos.",
    architecture:
      "Node.js 24 sin framework con node:sqlite; sesiones con cookie HttpOnly, permisos validados en el servidor y contenedor Docker. La demo da a cada visitante una copia privada en memoria con datos ficticios.",
    learning:
      "Coordinar el plazo de la cotización, el del pago y la disponibilidad del auto para no prometerlo dos veces.",
  },
  {
    id: "modernizador",
    name: "Modernizador",
    type: "Migración de sistemas",
    stack: ["C#", ".NET 10", "ASP.NET Core", ".NET Framework 4.0"],
    image: "modernizador-720.webp",
    ficha: "../casos/modernizador/",
    live: "https://modernizador-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/",
    health: "https://modernizador-gervasio-std.purpleocean-4aad06ee.chilecentral.azurecontainerapps.io/health",
    featured: true,
    goal: "Reemplazar una pieza de un sistema antiguo sin cambiar lo que calcula.",
    features:
      "Comparación de créditos con los dos motores, cuatro errores de migración para probar, cambio gradual con vuelta atrás, 24 reglas con su línea de código y bitácora de lo que propuso la IA.",
    architecture:
      "Módulo nuevo en .NET 10, sin dependencias. El código antiguo se compila para .NET Framework 4.0 y se carga desde .NET 10 en Linux. Los dos responden a la misma interfaz y la página es ASP.NET Core Razor Pages, sin base de datos.",
    learning:
      "Copiar también las rarezas del sistema antiguo y demostrar que nada cambió, en vez de darlo por hecho.",
  },
  {
    id: "caja",
    name: "Caja",
    type: "Punto de venta",
    stack: ["C#", ".NET 10", "WPF", "SQLite"],
    image: "caja-720.webp",
    ficha: "../casos/caja/",
    nota: "Programa para Windows · boleta simulada, sin validez tributaria",
    featured: true,
    goal: "Vender, fiar, cuadrar la caja y llevar el stock de un negocio chico, sin internet.",
    features:
      "Venta por unidad, peso o medida, lector de código de barras, vuelto, pago mixto, fiado, boleta simulada con historial, devoluciones, turnos de caja, stock, informes, perfiles de dueño y cajero, práctica guiada y respaldos automáticos.",
    architecture:
      "C# con .NET 10 y WPF sobre SQLite. La venta, la caja y el stock se guardan en una sola transacción; el rubro solo decide qué funciones parten encendidas.",
    learning:
      "Que alguien que casi no usa computador pueda vender sin ayuda, y que un corte de luz a mitad de una venta no deje nada a medias.",
  },
  {
    id: "cuadra",
    name: "Cuadra",
    type: "Conciliación bancaria",
    stack: ["C#", ".NET 10", "WPF", "SQLite"],
    image: "cuadra-720.webp",
    demo: "../cuadra/index.html",
    ficha: "../casos/cuadra/",
    nota: "Programa para Windows, con muestra en el navegador y código privado",
    privado: true,
    featured: true,
    goal: "Encontrar qué falta entre la cartola del banco y las ventas de un negocio chico.",
    features:
      "Lectura de cartola, ventas y facturas electrónicas, unión de lo que tiene una sola explicación, comparación de opciones, comprobantes, repetidos, cierre del mes con timbre e informe en Excel.",
    architecture:
      "C# con .NET 10 y WPF sobre SQLite, sin conexión a internet. La muestra del navegador es una versión pequeña en JavaScript, sin dependencias.",
    learning:
      "Decidir cuándo no unir dos movimientos, aunque tengan el mismo monto.",
  },
  {
    id: "sereno",
    name: "Sereno",
    type: "Monitoreo",
    stack: ["Node.js 24", "SQLite", "JavaScript"],
    image: "sereno-720.webp",
    demo: "../sereno/index.html",
    ficha: "../casos/sereno/",
    nota: "Uso personal, con muestra de invitado y código privado",
    privado: true,
    featured: true,
    goal: "Saber qué app del portafolio falló y arreglarla sin revisar cada consola.",
    features:
      "Estado de cada app, problemas con su avance, estadísticas, mapa, plataformas, cuentas de IA, suscripciones y aprobación de postulaciones.",
    architecture:
      "Node.js 24 sin dependencias, con SQLite integrado. La muestra usa la misma interfaz: el navegador mide el estado real de las apps y un simulador pone los datos personales.",
    learning:
      "Distinguir una app dormida de una caída sin tocarla, porque preguntarle la despierta.",
  },
  {
    id: "empleo",
    name: "Agente de empleo",
    type: "Agente de IA",
    stack: ["Python", "SQLite", "JavaScript"],
    image: "empleo-720.webp",
    demo: "../empleo/index.html",
    ficha: "../casos/empleo/",
    nota: "Uso personal, con muestra de invitado y código privado",
    privado: true,
    featured: true,
    goal: "Preparar postulaciones a la medida de cada aviso sin que nada salga sin aprobación.",
    features:
      "Lectura de avisos, filtro con razones, evaluación, borrador de carta y respuestas, aprobación de cada envío, seguimiento y agenda de entrevistas.",
    architecture:
      "Python sin dependencias y SQLite. Un filtro con reglas decide qué avisos lee Claude, y cada envío se reserva antes de salir.",
    learning:
      "Que un corte a mitad de un envío nunca termine en una postulación repetida.",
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
      "Nueve servicios, comprobaciones controladas, historial persistente, incidentes, alertas y límites de frecuencia.",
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
      "CSV/XLSX, montos en formato chileno, validación, duplicados, incompletos, agregaciones, visualizaciones y exportación segura.",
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
      "Extracción local de texto y PDF, OCR de imágenes, validación, aviso de facturas repetidas, estados, revisión humana, auditoría y API de consulta.",
    architecture:
      "Reglas deterministas y SQLite separan extracción, validación y decisiones humanas.",
    learning:
      "Conservar datos ausentes y exigir revisión humana antes de aprobar.",
  },
  {
    id: "laboratorio-ia",
    name: "Laboratorio de IA",
    type: "Algoritmos",
    stack: ["JavaScript", "HTML", "CSS"],
    demo: "../laboratorio-ia/index.html",
    code: "portal/laboratorio-ia",
    goal: "Comparar algoritmos de búsqueda, ordenamiento, planificación y simulación sobre los mismos datos.",
    features:
      "Edita una bodega, optimiza una ruta de reparto, busca valores, ordena trabajos, planifica reservas y compras o juega al gato contra minimax, azar, Monte Carlo y MCTS.",
    architecture:
      "JavaScript local con lógica independiente de la interfaz, trazas paso a paso y simulaciones reproducibles y cancelables.",
    learning:
      "Medir el costo de cada decisión y distinguir una solución óptima de una estimación.",
  },
];
