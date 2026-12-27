import { APPS } from "./apps-reales.js";
import { guardarEn, leerDe, olvidar } from "./memoria.js";

const MIN = 60_000;
export const LIMITE = 90_000;
const CADA = MIN;
const REPOSO = 3 * MIN;
const REINTENTO = 4000;
const TOPE_TEXTO = 500_000;
const TOPE_PAGINAS = 80;
const PACIENCIA = 8000;
const FRIA = 4000;
const RAIZ = new URL("../", document.baseURI);
const LABS = APPS.find((a) => a.id === "labs").salud;
const PERMITIDOS = new Set([RAIZ.origin, ...APPS.map((a) => new URL(a.salud).origin)]);

async function pedir(direccion, { limite = LIMITE, cuerpo = false } = {}) {
  const url = new URL(direccion, RAIZ);
  if (!PERMITIDOS.has(url.origin)) throw new Error("Dirección fuera de la lista.");
  if (!navigator.onLine) throw new Error("Sin conexión.");
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), limite);
  const inicio = performance.now();
  try {
    const r = await fetch(url, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", signal: corte.signal });
    const ms = Math.round(performance.now() - inicio);
    return { bien: r.ok, estado: r.status, ms, texto: cuerpo ? (await r.text()).slice(0, TOPE_TEXTO) : "" };
  } finally {
    clearTimeout(reloj);
  }
}

const oyentes = new Set();
export function alMedir(oyente) {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}
const avisar = () => oyentes.forEach((oyente) => oyente());


const previas = leerDe("medidas");
const medidasDe = (id) => (Array.isArray(previas?.[id]) ? previas[id].filter((m) => m?.momento > 0 && m.momento <= Date.now() && m.ms >= 0 && m.ms <= LIMITE).slice(-30) : []);
const fichas = new Map(APPS.map(({ id }) => [id, { estado: "comprobando", desde: Date.now(), momento: null, ms: null, codigo: null, arranque: null, medidas: medidasDe(id) }]));
const enCurso = new Map();
let ultimaRonda = 0;
let ultimoUso = Date.now();
let enPausa = false;

function medir(id) {
  if (enCurso.has(id)) return enCurso.get(id);
  const ficha = fichas.get(id);
  const { salud } = APPS.find((a) => a.id === id);
  const hacer = async () => {
    const inicio = Date.now();
    const dudar = () => {
      Object.assign(ficha, { estado: "comprobando", desde: inicio });
      avisar();
    };
    const demora = setTimeout(dudar, ficha.estado === "en-linea" ? PACIENCIA : 0);
    let r;
    try {
      let { bien, estado, ms } = await conRevancha(salud);
      let arranque = null;
      if (bien && ms > FRIA) {
        const otra = await pedir(salud).catch(() => null);
        if (otra?.bien) [arranque, ms] = [ms, otra.ms];
      }
      r = { estado: bien ? "en-linea" : "con-error", ms, codigo: estado, arranque };
      if (bien) {
        ficha.medidas = [...ficha.medidas, { momento: Date.now(), ms }].slice(-30);
        guardarEn("medidas", Object.fromEntries([...fichas].map(([cual, f]) => [cual, f.medidas])));
      }
    } catch (error) {
      r = { estado: error.name === "AbortError" ? "tarda" : (await hayRed()) ? "no-responde" : "sin-medir", ms: null, codigo: null, arranque: null };
    }
    clearTimeout(demora);
    enCurso.delete(id);
    Object.assign(ficha, r, { momento: Date.now(), desde: null });
    avisar();
    if (id === "labs") seguirHistorial(r.estado);
    return de(id);
  };
  const promesa = Promise.resolve().then(hacer);
  enCurso.set(id, promesa);
  return promesa;
}

const esperar = (ms) => new Promise((seguir) => setTimeout(seguir, ms));
async function conRevancha(salud) {
  const primera = await pedir(salud).catch((error) => {
    if (error.name === "AbortError") throw error;
    return null;
  });
  if (primera?.bien) return primera;
  await esperar(REINTENTO);
  return pedir(salud);
}
const hayRed = () => pedir("./", { limite: 10_000 }).then(() => true, () => false);
const de = (id) => ({ ...APPS.find((a) => a.id === id), ...fichas.get(id), midiendo: enCurso.has(id) });
export const medirUna = (id) => (fichas.has(id) ? medir(id) : null);
export async function medirTodas() {
  ultimaRonda = Date.now();
  await Promise.all([medirPortada(), ...APPS.map(({ id }) => medir(id))]);
  return APPS.map(({ id }) => de(id));
}


const historial = { estado: "leyendo", momento: null, servicios: {} };
const esDia = (t) => /^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(t));
function seguirHistorial(estado) {
  if (estado === "en-linea") {
    if (Date.now() - (historial.momento ?? 0) > 5 * MIN) leerHistorial();
  } else if (historial.estado === "leyendo") {
    historial.estado = "error";
    avisar();
  }
}
async function leerHistorial() {
  try {
    const r = await pedir(new URL("/api/publico/disponibilidad", LABS), { cuerpo: true });
    const { servicios } = JSON.parse(r.texto);
    const sanos = Object.entries(servicios).filter(([id, s]) => fichas.has(id) && Array.isArray(s?.dias)).map(([id, s]) => [id, {
      mediciones: Number(s.mediciones) || 0, porcentaje: Number.isFinite(s.disponibilidad) ? s.disponibilidad : null, mediana: Number.isFinite(s.mediana_ms) ? s.mediana_ms : null, frios: Number(s.arranques_en_frio) || 0,
      dias: s.dias.slice(-30).filter((d) => esDia(d?.dia)).map((d) => ({ dia: d.dia, mediciones: Number(d.mediciones) || 0, ok: Math.min(Number(d.ok) || 0, Number(d.mediciones) || 0) })),
    }]);
    Object.assign(historial, { estado: "listo", momento: Date.now(), servicios: Object.fromEntries(sanos) });
  } catch {
    if (historial.estado !== "listo") historial.estado = "error";
  }
  avisar();
}

const novedades = { estado: "leyendo", generado: null, notas: [] };
async function leerNovedades() {
  try {
    const r = await pedir("novedades/novedades.json", { cuerpo: true, limite: 20_000 });
    const { generado, notas } = JSON.parse(r.texto);
    Object.assign(novedades, { estado: "listo", generado, notas: notas.filter((n) => typeof n?.titulo === "string" && Date.parse(n.fecha)).map(({ numero, titulo, fecha }) => ({ numero, titulo, fecha })) });
  } catch {
    if (novedades.estado !== "listo") novedades.estado = "error";
  }
  avisar();
}


const sitio = { estado: "leyendo", rutas: [], paginas: [], avance: null, momento: null, portada: null, cortada: false };
const relativa = (direccion) => new URL(direccion, RAIZ).pathname.replace(/^\//, "");
async function medirPortada() {
  const r = await pedir("./", { limite: 20_000 }).catch(() => null);
  sitio.portada = r && { bien: r.bien, estado: r.estado, ms: r.ms, momento: Date.now() };
  avisar();
}
async function leerSitio() {
  try {
    const mapa = await pedir("sitemap.xml", { cuerpo: true, limite: 20_000 });
    const rutas = [...mapa.texto.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => relativa(m[1]));
    if (!mapa.bien || !rutas.length) throw new Error("sin mapa");
    Object.assign(sitio, { estado: "listo", rutas: [...new Set(rutas)].slice(0, TOPE_PAGINAS) });
  } catch {
    if (sitio.estado !== "listo") sitio.estado = "error";
  }
  avisar();
}

const ENTIDADES = { amp: "&", lt: "<", gt: ">", quot: "\"", "#39": "'", nbsp: " " };
const tituloDe = (texto) => (texto.match(/<title>([^<]*)<\/title>/i)?.[1] ?? "").replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, cual) => ENTIDADES[cual]).replace(/\s+/g, " ").trim();
function enlazadas(texto, desde) {
  const base = new URL(desde, RAIZ);
  return [...texto.matchAll(/<a\b[^<>]*?\shref="([^"#?]+)/g)].flatMap(([, destino]) => {
    try {
      const url = new URL(destino, base);
      const ruta = relativa(url);
      return url.origin === RAIZ.origin && /^(?:[\w-]+\/)+$/.test(ruta) && !/^(?:[a-z]{2}\/$|cargando\/|panel\/)/.test(ruta) ? [ruta] : [];
    } catch {
      return [];
    }
  });
}
let revision = null;
export const revisarSitio = () => (revision ??= recorrer().finally(() => (revision = null)));
async function recorrer() {
  if (sitio.estado !== "listo") await leerSitio();
  if (sitio.estado !== "listo") return;
  const cola = [...sitio.rutas];
  const vistas = new Set(cola);
  const paginas = [];
  sitio.cortada = false;
  sitio.avance = { listas: 0, total: cola.length };
  avisar();
  const trabajar = async () => {
    while (cola.length) {
      const ruta = cola.shift();
      try {
        const r = await pedir(ruta || "./", { cuerpo: true, limite: 20_000 });
        paginas.push({ ruta, titulo: tituloDe(r.texto), bien: r.bien, estado: r.estado, ms: r.ms, kb: Math.round(new Blob([r.texto]).size / 1024), enMapa: sitio.rutas.includes(ruta) });
        if (r.bien) for (const otra of enlazadas(r.texto, ruta || "./")) if (!vistas.has(otra) && vistas.size < TOPE_PAGINAS) {
          vistas.add(otra);
          cola.push(otra);
        }
      } catch {
        if (!(await hayRed())) {
          sitio.cortada = true;
          cola.length = 0;
          return;
        }
        paginas.push({ ruta, titulo: "", bien: false, estado: null, ms: null, kb: null, enMapa: sitio.rutas.includes(ruta) });
      }
      sitio.avance = { listas: paginas.length, total: vistas.size };
      avisar();
    }
  };
  await Promise.all([trabajar(), trabajar(), trabajar(), trabajar()]);
  if (sitio.cortada) {
    sitio.avance = null;
    avisar();
    return;
  }
  const orden = [...vistas];
  Object.assign(sitio, { avance: null, momento: Date.now(), paginas: paginas.sort((a, b) => orden.indexOf(a.ruta) - orden.indexOf(b.ruta)) });
  avisar();
}


export const foto = () => ({
  apps: APPS.map(({ id }) => de(id)), enPausa, enLinea: navigator.onLine,
  historial: { ...historial }, novedades: { ...novedades }, sitio: { ...sitio },
});
export const unaApp = (id) => (fichas.has(id) ? de(id) : null);

export function iniciar() {
  medirTodas();
  leerSitio();
  leerNovedades();
  const seguir = () => {
    ultimoUso = Date.now();
    if (!enPausa) return;
    enPausa = false;
    medirTodas();
    avisar();
  };
  for (const evento of ["pointerdown", "keydown", "wheel", "touchmove"]) addEventListener(evento, seguir, { passive: true });
  addEventListener("online", () => {
    medirTodas();
    if (sitio.estado !== "listo") leerSitio();
    if (novedades.estado !== "listo") leerNovedades();
  });
  addEventListener("offline", avisar);
  const tocar = () => {
    if (document.hidden || enPausa) return;
    if (Date.now() - ultimoUso > REPOSO) {
      enPausa = true;
      avisar();
    } else if (Date.now() - ultimaRonda >= CADA) medirTodas();
  };
  setInterval(tocar, 5000);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    ultimoUso = Date.now();
    tocar();
  });
}
export function olvidarMedidas() {
  olvidar("medidas");
  for (const f of fichas.values()) f.medidas = [];
  avisar();
}
