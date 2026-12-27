import * as D from "./datos.js";
import { BUSCADAS, CRITERIOS, NUEVA } from "./empleos.js";
import { guardarEn, leerDe } from "./memoria.js";
import { calcular } from "./plazos.js";

const { MIN, HORA, DIA, TRAMO, APPS, SITIO, appDe, azar, iso } = D;

export class ErrorApi extends Error {
  constructor(estado, mensaje) {
    super(mensaje);
    this.estado = estado;
  }
}


const VIGENCIA = 12 * HORA;
const nuevo = D.crear();
function vigente(x) {
  const edad = Date.now() - x?.creado;
  return x?.version === nuevo.version && edad >= 0 && edad < VIGENCIA && Object.keys(nuevo).every((k) => typeof x[k] === typeof nuevo[k] && Array.isArray(x[k]) === Array.isArray(nuevo[k]));
}
const guardado = leerDe("estado");
let e = vigente(guardado) ? guardado : nuevo;
if (guardado && e === nuevo) guardarEn("estado", e);
export const estado = () => e;

const oyentes = new Set();
export function alCambiar(oyente) {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}
function cambio(...temas) {
  guardarEn("estado", e);
  for (const tema of temas) for (const oyente of [...oyentes]) oyente("cambio", tema);
}
const id = () => (e.siguiente += 1);
function anotar(tipo, titulo, detalle = null, resultado = "hecho") {
  e.registro.unshift({ id: id(), momento: Date.now(), tipo, titulo, detalle, resultado });
}

let reloj = null;
function programar(ms, que, dato = null) {
  e.tareas.push({ cuando: Date.now() + ms, que, dato });
  ponerReloj();
}
const quitar = (...cuales) => (e.tareas = e.tareas.filter((t) => !cuales.includes(t.que)));
function ponerReloj() {
  clearTimeout(reloj);
  if (!e.tareas.length) return;
  reloj = setTimeout(correr, Math.max(0, Math.min(...e.tareas.map((t) => t.cuando)) - Date.now()));
}
function correr() {
  const ahora = Date.now();
  const listas = e.tareas.filter((t) => t.cuando <= ahora).sort((a, b) => a.cuando - b.cuando);
  e.tareas = e.tareas.filter((t) => t.cuando > ahora);
  for (const { que, dato } of listas) TAREAS[que](dato);
  ponerReloj();
}


const DETALLES = {
  "en-linea": "Encendida, según Azure.", dormida: "Durmiendo: se enciende con la primera visita.", apagada: "La apagaste. No abre para nadie hasta que la enciendas.",
  despertando: "Encendiendo.", apagando: "Apagando.", caida: "Tres intentos seguidos sin respuesta.",
};
function poner(cual, nuevo) {
  Object.assign(e.apps[cual], { estado: nuevo, desde: Date.now(), inicio: ["despertando", "apagando"].includes(nuevo) ? Date.now() : null });
}
function dejarDormir(cual) {
  e.tareas = e.tareas.filter((t) => !(t.que === "dormir" && t.dato === cual));
  programar(5 * MIN, "dormir", cual);
}
const falla = () => e.problemas.find((p) => p.clave === "app-rentacar" && !p.cerrado);

function encender(cual) {
  if (["despertando", "apagando", "en-linea"].includes(e.apps[cual].estado)) return;
  e.apps[cual].rota = cual === "rentacar" && ["detectado", "encargado"].includes(falla()?.estado);
  poner(cual, "despertando");
  programar(3200 + azar(`${cual}${Date.now()}`) * 3000, "encendida", cual);
}
function apagar(cual) {
  poner(cual, "apagando");
  programar(2400, "apagada", cual);
}
function medir(cual) {
  if (e.apps[cual].estado !== "en-linea") throw new ErrorApi(409, "Está dormida: enciéndela antes de medir.");
  const ms = Math.round(95 + azar(`${cual}${Date.now()}`) * 160);
  e.apps[cual].medidas.push({ momento: Date.now(), ms, bien: true, motivo: "latido" });
  anotar("accion", `Medir ${appDe(cual).nombre}`, `${ms} ms`);
  dejarDormir(cual);
  if (cual === "rentacar" && falla()?.estado === "comprobando") {
    quitar("cerrar");
    programar(900, "cerrar");
  }
}

const TAREAS = {
  encendida(cual) {
    const app = e.apps[cual];
    const { nombre } = appDe(cual);
    const ms = Date.now() - app.inicio;
    if (app.rota) {
      poner(cual, "caida");
      anotar("accion", `Encender ${nombre}`, "No respondió. El problema sigue abierto.", "falló");
    } else {
      poner(cual, "en-linea");
      app.medidas.push({ momento: Date.now(), ms, bien: true, motivo: "despertar" });
      anotar("accion", `Encender ${nombre}`, `Respondió en ${(ms / 1000).toFixed(1).replace(".", ",")} s.`);
      dejarDormir(cual);
    }
    cambio("apps", "problemas");
  },
  apagada(cual) {
    poner(cual, "apagada");
    anotar("accion", `Apagar ${appDe(cual).nombre}`, "Quedó apagada hasta que la enciendas.");
    if (cual === "rentacar" && falla()) {
      quitar("tomar", "paso", "reparado", "cerrar");
      e.encargo = null;
      Object.assign(falla(), { estado: "solo", cerrado: Date.now(), resultado: null });
    }
    cambio("apps", "problemas");
  },
  dormir(cual) {
    if (e.apps[cual].estado !== "en-linea") return;
    poner(cual, "dormida");
    anotar("suceso", `${appDe(cual).nombre} se durmió`, "Cinco minutos sin visitas.");
    cambio("apps");
  },

  tomar() {
    e.encargo.estado = "trabajando";
    programar(1200, "paso", 0);
    cambio("problemas");
  },
  paso(n) {
    e.encargo.pasos.push({ texto: D.PASOS[n], momento: Date.now() });
    if (n === 2) {
      e.tareas = e.tareas.filter((t) => !(t.que === "encendida" && t.dato === "rentacar"));
      poner("rentacar", "despertando");
    }
    if (n === 3) poner("rentacar", "en-linea");
    if (n + 1 < D.PASOS.length) programar(3400, "paso", n + 1);
    else programar(3000, "reparado");
    cambio("problemas", "apps");
  },
  reparado() {
    Object.assign(falla(), { estado: "comprobando", resultado: D.ARREGLO, intentos: 1 });
    e.encargo = null;
    anotar("suceso", "El agente terminó con Rentacar", "Sereno lo está comprobando con su propia lectura.");
    dejarDormir("rentacar");
    programar(90_000, "cerrar");
    cambio("problemas", "apps");
  },
  cerrar() {
    const abierta = falla();
    if (!abierta) return;
    Object.assign(abierta, { estado: "resuelto", cerrado: Date.now() });
    anotar("suceso", `Resuelto: ${abierta.titulo}`, abierta.resultado);
    cambio("problemas", "apps");
  },

  leida(fuente) {
    delete e.leyendo[fuente];
    if (fuente === "suscripciones") e.suscripciones.momento = Date.now();
    if (fuente === "enlaces") e.cuentasLeidas = Date.now();
    cambio(fuente === "enlaces" ? "enlaces" : fuente);
  },
  revisar(listas) {
    if (listas >= 42) {
      e.revision = { momento: Date.now(), avance: null };
      anotar("suceso", "Revisión del portafolio terminada", "42 enlaces, uno roto.");
    } else {
      e.revision.avance = { fase: listas < 12 ? "páginas" : "enlaces", listas: listas < 12 ? listas : listas - 11, total: listas < 12 ? 11 : 31 };
      programar(420, "revisar", listas + 5);
    }
    cambio("revision");
  },

  local({ accion, apps }) {
    e.locales.abiertas = accion === "levantar" ? apps : [];
    e.locales.propia = accion === "levantar";
    Object.assign(e.locales.tarea, { fin: Date.now(), resultado: "listo" });
    anotar("accion", accion === "levantar" ? `Levantar ${apps.map((a) => appDe(a).nombre).join(", ")} en este PC` : "Detener las apps de este PC");
    cambio("locales");
  },

  recogida(cual) {
    const p = propuesta(cual);
    if (!p?.decision) return;
    Object.assign(p.decision, { entregada: true, retirable: false });
    if (p.decision.cual === "aprobar") programar(4500, "enviada", cual);
    cambio("empleo");
  },
  enviada(cual) {
    const p = propuesta(cual);
    Object.assign(p, { decision: null, estado: p.tipo === "respuesta" ? "respondido" : "postulado", enviada: Date.now(), bloqueo: "" });
    e.empleo.actividad.unshift({ tipo: p.tipo === "respuesta" ? "correo_enviado" : "postulacion_enviada", cuando: Date.now(), propuesta: cual, empresa: p.aviso.empresa, titulo: p.envio.asunto || `Formulario de ${p.aviso.titulo}`, contacto: p.envio.destino, detalle: "Simulación: no salió ningún correo." });
    cambio("empleo");
  },
  respuesta({ mensaje, texto, cambioDe = null }) {
    const m = e.empleo.mensajes.find((x) => x.id === mensaje);
    if (m) m.estado = "respondido";
    e.empleo.mensajes.push({ id: id(), de: "agente", propuesta: cambioDe, texto, momento: Date.now(), estado: null });
    e.empleo.estado = "listo";
    cambio("empleo");
  },
};


export function prepararFalla() {
  if (falla()?.estado === "detectado" && e.apps.rentacar.estado === "caida") return;
  quitar("tomar", "paso", "reparado", "cerrar");
  e.tareas = e.tareas.filter((t) => t.dato !== "rentacar");
  e.encargo = null;
  e.problemas = e.problemas.filter((p) => p.clave !== "app-rentacar");
  e.problemas.unshift({ ...D.FALLA, id: id(), estado: "detectado", abierto: Date.now() - MIN, cerrado: null, resultado: null, intentos: 0 });
  Object.assign(e.apps.rentacar, { estado: "caida", desde: Date.now() - 2 * MIN, inicio: null, rota: false });
  anotar("suceso", D.FALLA.titulo, D.FALLA.detalle, "falló");
  cambio("problemas", "apps");
}
const abiertos = () => e.problemas.filter((p) => !p.cerrado);
const vistaProblema = (p) => ({ ...p, desde: p.abierto });
const encargo = () => e.encargo && { id: e.encargo.id, creado: e.encargo.creado, estado: e.encargo.estado, ultimo: e.encargo.pasos.at(-1) ?? null };

function promptDe(lista) {
  return [
    `# Sereno: ${lista.length === 1 ? "un problema" : `${lista.length} problemas`} por resolver`, "",
    ...lista.flatMap((p, i) => [`## ${i + 1}. ${p.titulo}`, `- Qué se vio: ${p.detalle}`, "- Solución propuesta: lee el registro de la app, busca por qué se cerró y reiníciala. Si es del código, corrígelo en una rama con su prueba.", ""]),
    "Cuenta cada avance. Pide el visto bueno antes de publicar, borrar o hacer algo que cueste dinero.",
  ].join("\n");
}


const fuente = (cual, nombre, extra = {}) => ({ id: cual, nombre, estado: "conectado", momento: Date.now() - 4 * MIN, error: null, motivo: null, leyendo: Boolean(e.leyendo[cual]), conexion: "bien", fallos: 0, ...extra });
const sinConectar = (cual, nombre) => fuente(cual, nombre, { estado: "sin-conectar", momento: null, motivo: "Sin conectar en esta muestra.", datos: null });
const deAzure = () => fuente("azure", "Azure", { momento: e.azure });

const version = (cual) => {
  const pendientes = { reservaya: 2, labs: 1 }[cual] ?? 0;
  return { sha: D.cambio(cual), pendientes, titulo: { rentacar: "Cotización con hora de entrega", taskflow: "Buscar tarjetas por responsable", snake: "Tabla de puntajes por semana" }[cual] ?? "Mejoras de lectura en pantallas chicas" };
};
function flujo(cual, atras) {
  const { nombre } = appDe(cual);
  const mal = cual === "snake" && atras === 0;
  const momento = iso(Date.now() - (1 + atras * 3 + azar(`${cual}p`) * 4) * DIA);
  return { archivo: `${cual}.yml`, titulo: nombre, estado: "completed", conclusion: mal ? "failure" : atras && azar(`${cual}${atras}`) > 0.86 ? "failure" : "success", commit: version(cual).titulo, sha: D.cambio(cual), url: `https://codigo.example/pruebas/${cual}-${atras}`, momento, duracion: 95_000 };
}
const flujos = () => APPS.map(({ id: cual }) => ({ ...flujo(cual, 0), historial: Array.from({ length: 8 }, (_, i) => flujo(cual, i)) }));

function vistaApp({ id: cual, nombre, tipo, stack, url, partes, usaBase }) {
  const { estado: hoy, inicio, medidas, desde } = e.apps[cual];
  return {
    id: cual, nombre, tipo, stack, url, partes, estado: hoy, detalle: DETALLES[hoy], despertando: inicio ? { inicio } : null, medicion: medidas.at(-1) ?? null, version: version(cual),
    desplegada: iso(Date.now() - (3 + azar(`${cual}v`) * 16) * DIA), pruebas: [flujo(cual, 0)],
    azure: { replicas: hoy === "en-linea" ? 1 : 0, maximo: 1, cpu: 0.25, memoria: "0.5Gi", region: "Región de ejemplo", usaBase }, desde,
  };
}

const vencenPronto = () => e.suscripciones.equipos.filter((x) => x.tipo === "suscripcion" && ficha(x).atencion);
function atencion() {
  const lista = abiertos().filter((p) => p.estado !== "comprobando").map((p) => ({ gravedad: p.gravedad, id: p.clave, titulo: p.titulo, detalle: p.detalle, destino: p.destino, quien: null }));
  const vencen = vencenPronto();
  if (vencen.length) lista.push({ gravedad: 2, id: "suscripciones", titulo: vencen.length === 1 ? "Una suscripción vence pronto" : `${vencen.length} suscripciones vencen pronto`, detalle: vencen.map((x) => x.cliente || x.codigo).join(", "), destino: "#/suscripciones", quien: null });
  const decidir = e.empleo.propuestas.filter((p) => !p.decision && p.estado === "preparado").length;
  if (decidir) lista.push({ gravedad: 3, id: "empleo", titulo: decidir === 1 ? "Una postulación por decidir" : `${decidir} postulaciones por decidir`, detalle: "El agente espera tu respuesta para enviarlas.", destino: "#/empleo", quien: null });
  lista.push({ gravedad: 2, id: "pruebas-snake", titulo: "Fallaron las pruebas de Snake", detalle: "La versión publicada sigue siendo la anterior.", destino: "#/apps/snake", quien: null });
  lista.push({ gravedad: 3, id: "rotos", titulo: "Un enlace roto en el portafolio", detalle: "Lleva a un artículo que ya no existe.", destino: "#/portafolio", quien: null });
  return lista;
}

const sitio = () => ({ nombre: "Portafolio", url: `${SITIO}/`, dominio: "portafolio.example", bien: true, estado: 200, ms: 164, detalle: "Responde." });
const otros = () => [{ nombre: "Tienda de ejemplo", url: "https://tienda.example/", dominio: "tienda.example", bien: true, estado: 200, ms: 231, detalle: "Responde." }];
const dominio = () => ({ dominio: "portafolio.example", a: [], ns: ["ns1.nombres.example", "ns2.nombres.example"], www: null, certificado: { vence: iso(Date.now() + 57.5 * DIA), emisor: "Emisor de ejemplo", valido: true }, vence: iso(Date.now() + 291.5 * DIA), registrador: "Registrador de ejemplo", dnsEsperado: true });
const base = () => ({ nombre: "base-de-ejemplo", estado: "Ready", version: "17", region: "Región de ejemplo", respaldoDias: 7, discoGb: 32 });
const PAGINAS = [["", "pagina", 118, 41], ["proyectos/", "pagina", 96, 28], ["casos/", "pagina", 104, 22], ["casos/caja/", "pagina", 121, 35], ["a-pedido/", "pagina", 99, 24], ["estado/", "pagina", 87, 17], ["arquitectura/", "pagina", 92, 19], ["laboratorio-ia/", "pagina", 133, 46], ["cv.html", "pagina", 75, 14], ["tf/", "atajo", 58, 2], ["rv/", "atajo", 61, 2]];
const revisado = () => ({
  sitio: SITIO, total: 42, bien: 38, omitidos: 3, dudosos: [], recortado: false, error404: true,
  paginas: PAGINAS.map(([ruta, tipo, ms, kb]) => ({ url: `${SITIO}/${ruta}`, titulo: ruta, tipo, estado: 200, bien: true, ms, kb, cuenta: tipo === "pagina", faltas: [] })),
  rotos: [{ url: "https://revista.example/articulo-antiguo", resultado: "roto", detalle: "Respondió 404.", estado: 404, paginas: [`${SITIO}/casos/`] }],
});
const github = () => fuente("github", "GitHub", { datos: {
  repo: "ejemplo/portafolio", modo: "sin clave", cupo: { limite: 60, quedan: 47, renueva: Date.now() + 38 * MIN }, flujos: flujos(),
  pr: [{ numero: 12, titulo: "ReservaYa: aviso antes de liberar una hora", borrador: false, actualizado: iso(Date.now() - 7 * HORA), url: "https://codigo.example/cambios/12" }],
  descargas: [{ archivo: "Caja-1.1.zip", version: "caja-v1.1.0", momento: iso(Date.now() - 9 * DIA), veces: 23, mb: 70, url: "https://codigo.example/caja/1.1" }, { archivo: "Caja-1.0.zip", version: "caja-v1.0.0", momento: iso(Date.now() - 31 * DIA), veces: 14, mb: 69, url: "https://codigo.example/caja/1.0" }],
} });
const proveedores = () => ["github", "cloudflare", "hostinger", "claude", "openai", "groq"].map((cual) => ({ id: cual, nombre: cual, url: "https://estado.example/", nivel: cual === "openai" ? "minor" : "none" }));

const fallasDe = (cual, desde) => (cual === "rentacar" ? e.problemas.filter((p) => p.clave === "app-rentacar" && p.abierto >= desde).map((p) => p.abierto) : []);
function actividad(horas) {
  const hasta = Date.now();
  const desde = hasta - horas * HORA;
  return { desde, hasta, tramo: TRAMO, fuente: fuente("actividad", "Actividad en Azure"), apps: APPS.map(({ id: cual, nombre }) => ({ id: cual, nombre, tramos: D.tramos(cual, desde, hasta, e.apps[cual]), fallas: fallasDe(cual, desde), respuestas: [] })) };
}

function estadisticas() {
  const ahora = Date.now();
  const dias = Array.from({ length: 30 }, (_, i) => ({ dia: new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(ahora - (29 - i) * DIA), vistas: 6 + Math.floor(azar(`v${i}`) * 31) }));
  const vistas = dias.reduce((n, d) => n + d.vistas, 0);
  const clics = { taskflow: 34, reservaya: 22, tiendanova: 27, bodeganet: 19, rentacar: 15, snake: 31, interrogatorio: 12, modernizador: 9 };
  return {
    visitas: fuente("visitas", "Visitas del portafolio", { datos: {
      vistas, visitantes: Math.round(vistas * 0.41), dias, dispositivos: [{ tipo: "movil", porcentaje: 61 }, { tipo: "escritorio", porcentaje: 36 }, { tipo: "tablet", porcentaje: 3 }],
      paginas: [["/", 0.44], ["/proyectos/", 0.19], ["/casos/caja/", 0.12], ["/laboratorio-ia/", 0.09], ["/cv.html", 0.07]].map(([ruta, parte]) => ({ ruta, vistas: Math.round(vistas * parte) })),
      clics: Object.entries(clics).map(([app, n]) => ({ app, clics: n })).sort((a, b) => b.clics - a.clics), abiertas: {},
    } }),
    trafico: fuente("trafico", "Errores y demoras en Azure"), actividad: fuente("actividad", "Actividad en Azure"), descargas: github().datos.descargas, desde: ahora - 14 * DIA,
    apps: APPS.map(({ id: cual, nombre }) => {
      const suyos = D.tramos(cual, ahora - 14 * DIA, ahora, e.apps[cual]);
      const mediciones = 24 + Math.floor(azar(`${cual}m`) * 60);
      return {
        id: cual, nombre, peticiones: suyos.reduce((n, t) => n + t.peticiones, 0), errores: cual === "rentacar" ? 7 : cual === "reservaya" ? 1 : 0, rechazos: Math.floor(azar(`${cual}r`) * 26), demora: 70 + Math.round(azar(cual) * 150),
        reinicios: cual === "rentacar" ? 1 : 0, encendida: suyos.filter((t) => t.replicas).length * TRAMO, conDatos: true, caidas: 0, clics: clics[cual] ?? 0, abierta: { mediciones, porcentaje: cual === "rentacar" ? 96.4 : 100, mediana: 240, arranques: 9, dias: [] },
      };
    }),
  };
}


function ficha({ suspendida, ...x }) {
  const falta = x.vence ? Date.parse(x.vence) - Date.now() : Infinity;
  const cual = suspendida ? "suspendida" : falta <= 0 ? "vencida" : "activa";
  return { ...x, estado: cual, atencion: cual !== "suspendida" && falta < 7 * DIA && falta > -14 * DIA };
}
const vistaSuscripciones = () => ({
  ...fuente("suscripciones", "Suscripciones", { momento: e.suscripciones.momento }), leida: true, porLeer: false, ilegibles: 0, llena: false, enCurso: {}, movimientos: e.suscripciones.movimientos,
  equipos: e.suscripciones.equipos.map(ficha).sort((a, b) => (Date.parse(a.vence) || Infinity) - (Date.parse(b.vence) || Infinity)),
});
const corto = (texto, largo) => String(texto ?? "").trim().slice(0, largo);

function ordenar(cual, accion, cuerpo) {
  const x = e.suscripciones.equipos.find((y) => y.id === cual);
  if (!x) throw new ErrorApi(404, "Ese equipo no existe.");
  if (cuerpo.revision !== x.revision) throw new ErrorApi(409, "Esta suscripción cambió mientras la mirabas. Revísala y confirma de nuevo.");
  let detalle = "";
  let titulo = { suspender: "Suspender", reanudar: "Reanudar", datos: "Editar los datos de", codigo: "Código manual para" }[accion];
  if (accion === "activar") {
    const cuenta = calcular(x, cuerpo);
    if (!cuenta) throw new ErrorApi(422, "Escribe la duración: de 1 a 3650 días o de 1 a 120 meses.");
    titulo = cuerpo.reemplazar ? "Corregir el plazo de" : cuenta.suma ? "Extender" : "Activar";
    Object.assign(x, { tipo: "suscripcion", plan: cuerpo.plan, suspendida: false, vence: cuenta.vence ? iso(cuenta.vence) : null });
    detalle = x.vence ? `${{ semana: "7 días", mes: "1 mes", ano: "12 meses" }[cuerpo.plan] ?? `${cuerpo.cantidad} ${cuerpo.unidad}`}, hasta ${x.vence}` : "Sin vencimiento";
  }
  if (accion === "suspender" || accion === "reanudar") x.suspendida = accion === "suspender";
  if (accion === "activar" || accion === "datos") for (const [campo, largo] of [["cliente", 80], ["contacto", 120], ["nota", 300]]) if (campo in cuerpo) x[campo] = corto(cuerpo[campo], largo);
  if (accion === "codigo") x.codigoManual = iso(Date.now());
  x.revision += 1;
  e.suscripciones.movimientos.unshift({ equipo: x.id, accion, detalle, creado: iso(Date.now()) });
  anotar("accion", `${titulo} ${x.codigo}`);
  cambio("suscripciones");
  return { equipo: ficha(x), ...(accion === "codigo" && { permiso: `CODIGO-DE-MUESTRA.${x.codigo}.no-abre-nada`, vence: x.vence }) };
}
function registrar(cuerpo) {
  if (corto(cuerpo.equipo, 200).length < 8) throw new ErrorApi(422, "Pega el identificador completo. En la muestra sirve cualquier texto de 8 letras o más.");
  const n = e.suscripciones.equipos.length + 1;
  const codigo = `CAJA-MSTR-${Array.from({ length: 4 }, (_, i) => "ACDEFGHJKMNPQRTWXY347"[Math.floor(azar(`${Date.now()}${i}`) * 21)]).join("")}`;
  const x = { id: n, app: "caja", nombre: "Caja", codigo, tipo: "prueba", plan: "prueba", cliente: "", contacto: "", nota: "", suspendida: false, vence: iso(Date.now() + 7 * DIA), inicio: iso(Date.now()), visto: null, creado: iso(Date.now()), version: "sin conexión", terminos: "", revision: 1, codigoManual: null };
  e.suscripciones.equipos.push(x);
  e.suscripciones.movimientos.unshift({ equipo: n, accion: "registrar", detalle: "Prueba de 7 días", creado: iso(Date.now()) });
  anotar("accion", `Registrar ${codigo}`);
  cambio("suscripciones");
  return { equipo: ficha(x) };
}


const propuesta = (cual) => e.empleo.propuestas.find((p) => p.id === cual);
const vistaPropuesta = ({ corta, ...p }) => ({ ...p, sinAprobar: p.enviada ? "Ya se envió." : p.bloqueo ? "Primero resuelve lo que falta: escríbeselo al agente en el chat." : null, sinRechazar: Boolean(p.enviada) });
const vistaEmpleo = () => ({
  llego: true, conocido: true, tope: 10, ilegibles: 0, generado: e.empleo.generado, propuestas: e.empleo.propuestas.map(vistaPropuesta), actividad: e.empleo.actividad,
  chat: { atento: true, visto: Date.now(), estado: e.empleo.estado, hasta: null, mensajes: e.empleo.mensajes },
});
function decidir(cual, elegidas) {
  const lista = (elegidas ?? []).map(({ id: n, sello }) => ({ p: propuesta(n), sello }));
  if (!lista.length || lista.some(({ p, sello }) => !p || p.sello !== sello)) throw new ErrorApi(409, "La propuesta cambió mientras la mirabas. Revísala de nuevo.");
  for (const { p } of lista) {
    if (cual === "aprobar" && vistaPropuesta(p).sinAprobar) throw new ErrorApi(409, vistaPropuesta(p).sinAprobar);
    p.decision = { cual, entregada: false, retirable: true };
    e.tareas = e.tareas.filter((t) => !(t.que === "recogida" && t.dato === p.id));
    programar(9000, "recogida", p.id);
    anotar("accion", `${cual === "aprobar" ? "Aprobar" : "Rechazar"} ${p.aviso.titulo}`, p.aviso.empresa);
  }
  cambio("empleo");
}

const plano = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
function corregir(p, cambiar) {
  cambiar(p);
  e.empleo.corregidas += 1;
  p.sello = `muestra-${p.id}-${e.empleo.corregidas + 1}`;
}
function contestar(texto, sobre) {
  const t = plano(texto);
  const { propuestas, actividad: hechos } = e.empleo;
  const p = propuesta(sobre) ?? propuestas.find((x) => t.includes(plano(x.aviso.titulo))) ?? propuestas.find((x) => t.includes(plano(x.aviso.empresa)));
  const libre = p && !p.decision && !p.enviada;
  const nombre = p && `${p.aviso.titulo}, de ${p.aviso.empresa}`;
  const por = propuestas.filter((x) => !x.decision && !x.enviada);
  if (/revisa los correos/.test(t)) {
    const pide = hechos.find((a) => a.tipo === "entrevista_propuesta");
    return { texto: `Revisé los correos y no hay nuevos.${pide ? ` Sigue pendiente ${pide.empresa}: ${pide.detalle}` : ""}` };
  }
  if (/dato que falta/.test(t)) {
    const suya = p?.bloqueo ? p : por.find((x) => x.bloqueo);
    if (!suya) return { texto: "Ahora no me falta ningún dato: puedes decidir todas en Propuestas." };
    if (!texto.split(":").slice(1).join(":").trim()) return { texto: `${suya.bloqueo}. Escríbelo después de los dos puntos y la dejo lista.` };
    corregir(suya, (x) => {
      x.envio.respuestas = `${x.envio.respuestas}\n\n${suya.bloqueo.includes("fecha") ? "¿Cuándo puedes empezar?" : "Dato que faltaba"}\n${corto(texto.split(":").slice(1).join(":"), 120)}`.trim();
      x.bloqueo = "";
    });
    return { texto: `Listo, lo agregué al formulario de ${suya.aviso.titulo}. Quedó en Propuestas para que la apruebes.`, cambioDe: suya.id };
  }
  if (/acorta|mas breve|mas corta|mas directa/.test(t)) {
    if (!p) return { texto: "¿De cuál carta? Abre la postulación y pulsa «Pedir un cambio», o escríbeme el nombre del cargo." };
    if (!libre) return { texto: `La de ${nombre} ya está decidida, así que no la cambié.` };
    if (!p.corta || p.envio.carta === p.corta) return { texto: `La carta de ${nombre} ya está en su versión más breve.` };
    corregir(p, (x) => (x.envio.carta = x.corta));
    return { texto: `Acorté la carta de ${nombre}. Quité el detalle y dejé lo principal. Revísala en Propuestas antes de aprobar.`, cambioDe: p.id };
  }
  if (p?.tipo === "respuesta" && libre && /horario|tono|formal|respuesta/.test(t)) {
    const nuevo = corto(texto.split(":").slice(1).join(":"), 120);
    if (/horario/.test(t) && !nuevo) return { texto: "¿Qué horario propones? Escríbelo después de los dos puntos." };
    corregir(p, ({ envio }) => {
      const partes = envio.carta.split("\n\n");
      if (/horario/.test(t)) partes.splice(-1, 0, `También podría ${nuevo.replace(/\.$/, "")}.`);
      else partes[0] = `Estimado equipo de ${p.aviso.empresa}:`;
      envio.carta = partes.join("\n\n");
    });
    return { texto: `Cambié la respuesta a ${p.aviso.empresa}. Revísala en Propuestas antes de aprobar.`, cambioDe: p.id };
  }
  if (/\bcv\b|curriculum/.test(t)) {
    if (!libre) return { texto: p ? `La de ${nombre} ya está decidida, así que no cambié su CV.` : "¿Para cuál aviso? Escríbeme el nombre del cargo." };
    corregir(p, (x) => (x.envio.cv_ajuste = "Sube el trabajo más parecido al aviso y baja los demás. Tus datos y fechas quedan iguales."));
    return { texto: `Preparé el CV para ${nombre}: subí el trabajo más parecido. No agregué nada que no esté en tu CV.`, cambioDe: p.id };
  }
  if (/calzo|calce|nota/.test(t) && p) return { texto: `${p.evaluacion.nota} de 100 para ${nombre}. ${p.evaluacion.motivo}` };
  if (/por decidir/.test(t)) return { texto: por.length ? `Tienes ${por.length}: ${por.map((x) => `${x.aviso.titulo}${x.bloqueo ? ` (${x.bloqueo.toLowerCase()})` : ""}`).join("; ")}.` : "No queda ninguna por decidir." };
  if (/me falta/.test(t) && p) return { texto: p.evaluacion.faltas.length ? `Para ${nombre} te faltaría: ${p.evaluacion.faltas.join("; ").toLowerCase()}.` : `Para ${nombre} cumples todo lo que piden.` };
  if (/criterios/.test(t)) return { texto: /:\s*\S/.test(texto) ? "Anotado para la próxima búsqueda. En la muestra los criterios no cambian lo que encuentro." : CRITERIOS };
  if (/avisos nuevos|busca/.test(t)) {
    if (e.empleo.nueva) return { texto: "Volví a mirar y no hay avisos nuevos desde la última búsqueda." };
    e.empleo.nueva = true;
    const nueva = D.propuesta(NUEVA, Math.max(...propuestas.map((x) => x.id)) + 1, Date.now());
    propuestas.unshift(nueva);
    e.empleo.generado = Date.now();
    return { texto: `${BUSCADAS}: ${nueva.aviso.titulo}, de ${nueva.aviso.empresa}, con ${nueva.evaluacion.nota} de 100. Dejé la postulación preparada para que la decidas.`, cambioDe: nueva.id };
  }
  if (/respondido|respuesta|correos/.test(t)) {
    const recibidos = hechos.filter((a) => a.tipo !== "postulacion_enviada");
    return { texto: recibidos.length ? recibidos.map((a) => `${a.empresa}: ${a.titulo}. ${a.detalle}`).join("\n") : "Todavía no responde ninguna." };
  }
  if (/envie|enviadas/.test(t)) return { texto: `Van ${propuestas.filter((x) => x.enviada).length} enviadas: ${propuestas.filter((x) => x.enviada).map((x) => `${x.aviso.titulo}, de ${x.aviso.empresa}`).join("; ")}.` };
  return { texto: "En esta muestra tengo respuestas preparadas y no entendí ese pedido. Prueba con una de las sugerencias que aparecen en gris al escribir: puedo acortar una carta, ajustar el CV, buscar avisos o decirte qué falta por decidir." };
}
function mensaje({ texto, propuesta: sobre = null }) {
  const limpio = corto(texto, 4000);
  if (!limpio) throw new ErrorApi(422, "Escribe un mensaje.");
  const m = { id: id(), de: "tu", propuesta: sobre, texto: limpio, momento: Date.now(), estado: "recibido" };
  e.empleo.mensajes.push(m);
  e.empleo.estado = "respondiendo";
  programar(1700, "contestar", m.id);
  cambio("empleo");
}
TAREAS.contestar = (cual) => {
  const m = e.empleo.mensajes.find((x) => x.id === cual);
  if (m) TAREAS.respuesta({ mensaje: cual, ...contestar(m.texto, m.propuesta) });
};


function limite(l, cuenta) {
  const ahora = Date.now();
  const comun = { nombre: l.nombre, minutos: l.minutos, ambito: null, usado: l.usado, renueva: l.renueva, momento: cuenta.leido, origen: cuenta.origen, agota: null, alFinal: null, ritmo: null, avance: [] };
  if (!l.renueva || l.renueva <= ahora) return { ...comun, vencida: Boolean(l.renueva) };
  const inicio = l.renueva - l.minutos * MIN;
  const pasado = (cuenta.leido - inicio) / HORA;
  if (pasado <= 0) return { ...comun, vencida: false };
  const porHora = l.usado / pasado;
  const alFinal = l.usado + (porHora * (l.renueva - ahora)) / HORA;
  return {
    ...comun, vencida: false, ritmo: { porHora, reciente: false }, alFinal, agota: alFinal > 100 ? ahora + ((100 - l.usado) / porHora) * HORA : null,
    avance: Array.from({ length: 9 }, (_, i) => ({ momento: inicio + (cuenta.leido - inicio) * (i / 8), usado: Math.round(l.usado * (i / 8) ** 1.25 * 10) / 10 })),
  };
}
function cobro({ proximo, renovacion }) {
  if (!proximo) return null;
  const fecha = new Date(`${proximo}T12:00:00`);
  const hoy = new Date().setHours(12, 0, 0, 0);
  if (renovacion !== "no") while (fecha.getTime() < hoy) fecha.setMonth(fecha.getMonth() + (renovacion === "anual" ? 12 : 1));
  const antes = new Date(fecha);
  antes.setMonth(antes.getMonth() - (renovacion === "anual" ? 12 : 1));
  return { fecha: fecha.getTime(), dias: Math.round((fecha.getTime() - hoy) / DIA), periodo: renovacion === "no" ? null : Math.round((fecha - antes) / DIA), seRenueva: renovacion !== "no" };
}
const vistaCuenta = (c) => ({
  ...c, cobro: cobro(c), limites: c.limites.map((l) => limite(l, c)), anteriores: [], porCompletar: c.precio === null || !c.proximo,
  enlace: PROGRAMAS.includes(c.herramienta) ? { estado: "conectada", motivo: null, proximo: null, tokens30: null } : null, consumo: PROGRAMAS.includes(c.id) ? D.consumo(c.id, Date.now()) : null,
});
const PROGRAMAS = ["claude", "codex"];

function guardarCuenta(d) {
  const nombre = corto(d.nombre, 40);
  if (!nombre) throw new ErrorApi(422, "Escribe el nombre de la cuenta.");
  const precio = d.precio === "" || d.precio === undefined ? null : Number(d.precio);
  if (precio !== null && !(precio >= 0 && precio < 1e9)) throw new ErrorApi(422, "El precio debe ser un número.");
  const datos = { nombre, precio, plan: corto(d.plan, 30) || null, planEscrito: Boolean(d.plan), moneda: d.moneda, renovacion: d.renovacion, proximo: /^\d{4}-\d{2}-\d{2}$/.test(d.proximo) ? d.proximo : null };
  const existente = e.cuentas.find((c) => c.id === d.id);
  if (existente) Object.assign(existente, datos);
  else e.cuentas.push({ id: `propia-${id()}`, herramienta: "otra", propia: true, limites: [], leido: Date.now(), origen: "mano", ...datos });
  anotar("accion", `Guardar la cuenta ${nombre}`);
  cambio("enlaces");
}
function anotarUso(d) {
  const cuenta = e.cuentas.find((c) => c.id === d.id);
  if (!cuenta) throw new ErrorApi(404, "Esa cuenta ya no está.");
  const uno = (valor, renueva, nombre, minutos) => {
    if (valor === "" || valor === undefined) return null;
    if (!(Number(valor) >= 0 && Number(valor) <= 100)) throw new ErrorApi(422, "El uso va de 0 a 100.");
    return { nombre, minutos, usado: Number(valor), renueva: renueva ? Date.parse(renueva) : null };
  };
  cuenta.limites = [uno(d.cinco, d.cincoRenueva, "Límite de 5 horas", 300), uno(d.semana, d.semanaRenueva, "Límite semanal", 10_080)].filter(Boolean);
  cuenta.leido = Date.now();
  cambio("enlaces");
}


const GB = 1024 ** 3;
function locales() {
  const { abiertas, propia, tarea } = e.locales;
  const curso = tarea && !tarea.fin ? tarea : null;
  return {
    disponible: true, copia: "Portafolio", propia, tarea, memoria: { total: 16 * GB, libre: (6.4 - abiertas.length * 0.7) * GB },
    apps: APPS.map(({ id: cual, nombre }, i) => ({ id: cual, nombre, puerto: 5001 + i, salud: "/", url: `http://localhost:${5001 + i}/`, abierta: abiertas.includes(cual), copia: abiertas.includes(cual) ? "Portafolio" : null, propia: abiertas.includes(cual), preparada: cual !== "interrogatorio",
      estado: curso?.ids.includes(cual) ? (curso.accion === "levantar" ? "abriendo" : "cerrando") : null })),
  };
}
function mandarLocal(accion, apps) {
  if (e.locales.tarea && !e.locales.tarea.fin) throw new ErrorApi(409, "Todavía está con la orden anterior.");
  if (!apps.length) throw new ErrorApi(422, "Elige al menos una app.");
  e.locales.tarea = { accion, apps: apps.map((a) => appDe(a).nombre), ids: apps, inicio: Date.now(), fin: null, resultado: "en curso", detalle: null };
  programar(4200, "local", { accion, apps });
  cambio("locales");
}


const LECTURAS = [
  [/^\/sesion$/, () => ({ configurado: true, abierta: e.sesion, remoto: false })],
  [/^\/resumen$/, () => {
    const resueltos = e.problemas.filter((p) => p.estado === "resuelto" && Date.now() - p.cerrado < HORA);
    return {
      apps: APPS.map(vistaApp), conexiones: [], atencion: atencion(), agente: { atento: true, visto: Date.now(), abiertos: abiertos().map(vistaProblema), encargo: encargo(), resueltos },
      fuentes: [deAzure(), fuente("github", "GitHub"), fuente("sitios", "Sitios públicos"), fuente("dominios", "Dominios")], sitios: [sitio(), ...otros()], dominio: dominio(),
      pruebas: flujos().map(({ historial, ...f }) => f), revision: { momento: e.revision.momento, paginas: PAGINAS.length, conError: 0, rotos: 1 },
    };
  }],
  [/^\/actividad\?horas=(\d+)$/, (horas) => actividad(Number(horas))],
  [/^\/apps\/([a-z]+)$/, (cual) => {
    const app = appDe(cual);
    if (!app) throw new ErrorApi(404, "No hay una app con ese nombre.");
    const ahora = Date.now();
    return {
      ...vistaApp(app), salud: `${app.url}salud`, carpeta: cual, repo: "ejemplo/portafolio", mediciones: e.apps[cual].medidas, actividad: D.tramos(cual, ahora - 14 * DIA, ahora, e.apps[cual]),
      historialPruebas: Array.from({ length: 5 }, (_, i) => flujo(cual, i)), fuentes: { azure: deAzure(), github: fuente("github", "GitHub"), actividad: fuente("actividad", "Actividad en Azure") },
    };
  }],
  [/^\/problemas$/, () => {
    const lista = abiertos().map(vistaProblema);
    return {
      atento: true, visto: Date.now(), abiertos: lista, encargo: encargo(), pasos: e.encargo?.pasos ?? [], prompt: lista.length ? promptDe(lista) : null, resueltos: [],
      historial: e.problemas.filter((p) => p.cerrado).sort((a, b) => b.cerrado - a.cerrado),
      fallas: [{ gravedad: 3, id: "copia", titulo: "Hace un mes que no guardas una copia de respaldo", detalle: "Conecta el disco y copia la carpeta de proyectos.", destino: "#/registro", quien: "dueño" }],
    };
  }],
  [/^\/estadisticas$/, estadisticas],
  [/^\/suscripciones$/, vistaSuscripciones],
  [/^\/empleo$/, vistaEmpleo],
  [/^\/mapa$/, () => ({
    apps: APPS.map((a) => ({ id: a.id, nombre: a.nombre, estado: e.apps[a.id].estado, detalle: DETALLES[e.apps[a.id].estado], usaBase: a.usaBase })), bases: [base()], portal: sitio(), dominio: dominio(), otros: otros(),
    repo: "ejemplo/portafolio", pruebas: flujos().map(({ titulo, conclusion }) => ({ titulo, conclusion })), proveedores: proveedores(), fuentes: [],
  })],
  [/^\/portafolio$/, () => ({
    sitios: fuente("sitios", "Sitios públicos", { datos: [sitio()] }), dominios: fuente("dominios", "Dominios", { datos: [dominio()] }), github: github(), portal: "portafolio.example",
    revision: fuente("revision", "Revisión del portafolio", { momento: e.revision.momento, avance: e.revision.avance, leyendo: Boolean(e.revision.avance), datos: revisado() }), local: { rama: "main", traido: Date.now() - 3 * HORA, copias: 2 },
  })],
  [/^\/plataformas$/, () => ({
    azure: { ...deAzure(), leyendo: Boolean(e.leyendo.azure), apps: APPS.length, bases: [base()], antiguos: [] }, github: github(), hostinger: sinConectar("hostinger", "Hostinger"), cloudflare: sinConectar("cloudflare", "Cloudflare"),
    dominios: fuente("dominios", "Dominios", { datos: [dominio()] }), proveedores: fuente("proveedores", "Estado de proveedores", { datos: proveedores() }), sitios: fuente("sitios", "Sitios públicos", { datos: [sitio(), ...otros()] }),
    suscripciones: fuente("suscripciones", "Suscripciones", { momento: e.suscripciones.momento, equipos: e.suscripciones.equipos.length }),
  })],
  [/^\/agentes$/, () => ({
    herramientas: D.herramientas(Date.now()), cuentas: e.cuentas.map(vistaCuenta), consumo: fuente("consumo", "Consumo de IA", { avance: null }), enlaces: fuente("enlaces", "Cuentas de IA", { momento: e.cuentasLeidas }), ordenes: {},
  })],
  [/^\/locales$/, locales],
  [/^\/registro(?:\?(.*))?$/, (consulta) => {
    const q = new URLSearchParams(consulta ?? "");
    const antes = Number(q.get("antes"));
    return e.registro.filter((f) => (!q.get("tipo") || f.tipo === q.get("tipo")) && (!antes || f.id < antes)).slice(0, 50);
  }],
];

const ORDENES = [
  [/^\/sesion$/, () => {
    e.sesion = true;
    cambio();
  }],
  [/^\/apps\/encender$/, () => {
    const dormidas = APPS.filter((a) => e.apps[a.id].estado === "dormida");
    dormidas.forEach((a) => encender(a.id));
    cambio("apps");
    return { encendiendo: dormidas.length };
  }],
  [/^\/apps\/([a-z]+)\/(encender|apagar|medir)$/, (cual, orden) => {
    if (!appDe(cual)) throw new ErrorApi(404, "No hay una app con ese nombre.");
    ({ encender, apagar, medir })[orden](cual);
    cambio("apps");
  }],
  [/^\/estado\/actualizar$/, () => {
    e.azure = Date.now();
    cambio("azure");
    for (const oyente of [...oyentes]) oyente("leido", String(e.azure));
  }],
  [/^\/problemas\/enviar$/, () => {
    if (e.encargo) throw new ErrorApi(409, "El agente ya tiene un encargo.");
    const lista = abiertos().filter((p) => p.estado === "detectado");
    if (!lista.length) throw new ErrorApi(409, "No hay problemas por enviar.");
    lista.forEach((p) => (p.estado = "encargado"));
    e.encargo = { id: (e.encargos += 1), creado: Date.now(), estado: "listo", pasos: [] };
    anotar("accion", "Enviar un problema al agente", lista.map((p) => p.titulo).join("; "));
    programar(1500, "tomar");
    cambio("problemas");
  }],
  [/^\/suscripciones\/leer$/, () => leerFuente("suscripciones")],
  [/^\/suscripciones\/registrar$/, (cuerpo) => registrar(cuerpo)],
  [/^\/suscripciones\/(\d+)\/(activar|suspender|reanudar|codigo|datos)$/, (cual, accion, cuerpo) => ordenar(Number(cual), accion, cuerpo)],
  [/^\/empleo\/(aprobar|rechazar)$/, (cual, cuerpo) => decidir(cual, cuerpo.elegidas)],
  [/^\/empleo\/retirar$/, ({ id: cual }) => {
    const p = propuesta(cual);
    if (!p?.decision?.retirable) throw new ErrorApi(409, "El agente ya la recogió.");
    p.decision = null;
    e.tareas = e.tareas.filter((t) => !(t.que === "recogida" && t.dato === cual));
    cambio("empleo");
  }],
  [/^\/empleo\/mensaje$/, mensaje],
  [/^\/empleo\/correos$/, () => mensaje({ texto: "Revisa los correos de mis postulaciones." })],
  [/^\/plataformas\/([a-z]+)\/comprobar$/, (cual) => {
    if (cual !== "revision") return leerFuente(cual);
    if (e.revision.avance) throw new ErrorApi(409, "La revisión ya está en marcha.");
    TAREAS.revisar(1);
  }],
  [/^\/cuentas$/, guardarCuenta],
  [/^\/cuentas\/uso$/, anotarUso],
  [/^\/cuentas\/quitar$/, ({ id: cual }) => {
    e.cuentas = e.cuentas.filter((c) => c.id !== cual || !c.propia);
    cambio("enlaces");
  }],
  [/^\/cuentas\/actualizar$/, () => {
    e.cuentas.filter((c) => !c.propia).forEach((c) => (c.leido = Date.now()));
    leerFuente("enlaces");
  }],
  [/^\/locales\/levantar$/, ({ apps }) => mandarLocal("levantar", (apps ?? []).filter(appDe))],
  [/^\/locales\/detener$/, () => mandarLocal("detener", e.locales.abiertas)],
];
function leerFuente(cual) {
  if (e.leyendo[cual]) return;
  e.leyendo[cual] = true;
  programar(1500, "leida", cual);
  cambio(cual);
}

function despachar(tabla, ruta, ...resto) {
  for (const [patron, hacer] of tabla) {
    const calza = ruta.match(patron);
    if (calza) return hacer(...calza.slice(1), ...resto);
  }
  throw new ErrorApi(404, "La muestra no incluye esa parte de Sereno.");
}
export const leer = (ruta) => despachar(LECTURAS, ruta);
export const enviar = (ruta, cuerpo) => despachar(ORDENES, ruta, cuerpo);
export function salir() {
  e.sesion = false;
  cambio();
}
export function reiniciar() {
  clearTimeout(reloj);
  e = D.crear();
  cambio();
}

export function decir(ruta) {
  const [, cual, orden] = ruta.match(/^\/apps\/([a-z]+)\/(encender|apagar)$/) ?? [];
  if (cual) return `${orden === "encender" ? "Encendiendo" : "Apagando"} ${appDe(cual).nombre} solo en esta página.`;
  return { "/empleo/mensaje": "Las respuestas del agente están preparadas." }[ruta] ?? null;
}

try {
  for (const ruta of ["/resumen", "/actividad?horas=24", "/problemas", "/estadisticas", "/suscripciones", "/empleo", "/mapa", "/portafolio", "/plataformas", "/agentes", "/locales", "/registro", ...APPS.map((a) => `/apps/${a.id}`)]) leer(ruta);
  if (!e.tareas.every((t) => Number.isFinite(t.cuando) && Object.hasOwn(TAREAS, t.que))) throw new Error("tareas");
} catch {
  e = nuevo;
  guardarEn("estado", e);
}
ponerReloj();
