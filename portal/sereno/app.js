import { escuchar, leer, salir } from "./api.js";
import { bienvenida, contar } from "./bienvenida.js";
import { anotarNube, cuandoFue, explicar, sondear } from "./conexion.js";
import { h, reemplazar, s } from "./dom.js";
import { hace, leidoHace, transcurrido } from "./formato.js";
import { ANGOSTA, aviso, ocultarGlobo, vacio } from "./piezas.js";
import { acceso } from "./vistas/acceso.js";
import { agentes } from "./vistas/agentes.js";
import { app, apps } from "./vistas/apps.js";
import { empleo, olvidarMarcadas } from "./vistas/empleo.js";
import { equipo } from "./vistas/equipo.js";
import { estadisticas } from "./vistas/estadisticas.js";
import { hoy } from "./vistas/hoy.js";
import { mapa } from "./vistas/mapa.js";
import { plataformas } from "./vistas/plataformas.js";
import { portafolio } from "./vistas/portafolio.js";
import { problemas } from "./vistas/problemas.js";
import { registro } from "./vistas/registro.js";
import { olvidarBusqueda, suscripciones } from "./vistas/suscripciones.js";

let SECCIONES = [];
const TODAS = [
  ["", "Hoy", hoy], ["empleo", "Empleo", empleo], ["apps", "Apps", apps], ["problemas", "Problemas", problemas], ["estadisticas", "Estadísticas", estadisticas],
  ["suscripciones", "Suscripciones", suscripciones], ["portafolio", "Portafolio", portafolio], ["mapa", "Mapa", mapa], ["plataformas", "Plataformas", plataformas], ["agentes", "Agentes", agentes], ["equipo", "Este PC", equipo], ["registro", "Registro", registro],
];
const EN_BARRA = ["", "empleo", "apps", "problemas"];
const ICONOS = {
  "": "M12 3a6 6 0 0 1 6 6c0 2.200-1.100 3.600-2.200 4.800-.7.8-.8 1.700-.8 2.700H9c0-1-.1-1.900-.8-2.700C7.100 12.600 6 11.200 6 9a6 6 0 0 1 6-6zM9.500 20.500h5",
  apps: "M4 4h6.500v6.500H4zM13.500 4H20v6.500h-6.500zM4 13.500h6.500V20H4zM13.500 13.500H20V20h-6.500z",
  problemas: "M12 4 21 19.500H3zM12 10v4.200M12 17v.01",
  empleo: "M4 8h16v11.500H4zM9 8V4.500h6V8M4 13h16",
  mas: "M5 12h.01M12 12h.01M19 12h.01",
};
const icono = (id) => s("svg", { viewBox: "0 0 24 24", width: 22, height: 22, "aria-hidden": "true", clase: `icono i-${id || "hoy"}` }, s("path", { d: ICONOS[id] }));

const raiz = document.getElementById("panel");
let caja = null;
let actual = null;
let turno = 0;
let vivo = null;
let ultimo = "";


function destino() {
  const [seccion = "", parametro = null] = location.hash.replace(/^#\/?/, "").split("/");
  if (seccion === "apps" && /^[a-z0-9-]{1,40}$/.test(parametro ?? "")) return { seccion, vista: app, parametro, titulo: "App" };
  const encontrada = SECCIONES.find(([id]) => id === seccion) ?? SECCIONES[0];
  return { seccion: encontrada[0], vista: encontrada[2], parametro: null, titulo: encontrada[1] };
}

async function cargar({ cambio = false, uso = false } = {}) {
  const mio = actual;
  try {
    const datos = await mio.vista.cargar(mio.parametro, uso);
    if (mio !== actual) return;
    const firma = JSON.stringify(datos, (clave, valor) => (["desde", "hasta", "libre"].includes(clave) ? undefined : valor?.id === "azure" ? { ...valor, id: "", momento: 0, leyendo: 0 } : valor));
    if (!cambio && firma === ultimo && !mio.vista.cadaMinuto) return;
    ultimo = firma;
    if (datos.resumen) contar(datos.resumen);
    ocultarGlobo();
    const util = { recargar: () => cargar({ cambio: true, uso: true }) };
    if (!mio.vista.alDia?.(datos, util)) reemplazar(caja, mio.vista.dibujar(datos, util));
    if (cambio) document.title = `${caja.querySelector("h1")?.textContent ?? mio.titulo} | Sereno, muestra`;
  } catch (error) {
    if (mio !== actual || [401, 423].includes(error.estado)) return;
    if (!cambio && ultimo) return aviso(error.message, true);
    reemplazar(caja, vacio(error.estado === 404 ? "No existe esa app" : "No se pudo cargar esta pantalla", error.message,
      h("button", { type: "button", clase: "boton", onclick: () => cargar({ cambio: true }) }, "Reintentar")));
  } finally {
    if (mio === actual) caja.setAttribute("aria-busy", "false");
  }
}

function navegar({ foco = true } = {}) {
  if (!caja) return;
  actual = { ...destino(), turno: ++turno };
  ultimo = "";
  for (const enlace of document.querySelectorAll("nav a[data-seccion]")) {
    if (enlace.dataset.seccion === actual.seccion) enlace.setAttribute("aria-current", "page");
    else enlace.removeAttribute("aria-current");
  }
  const mas = document.querySelector("details.mas");
  if (mas) {
    mas.open = false;
    mas.classList.toggle("activa", !EN_BARRA.includes(actual.seccion));
  }
  caja.setAttribute("aria-busy", "true");
  caja.replaceChildren(h("p", { clase: "cargando", role: "status" }, "Cargando…"));
  scrollTo(0, 0);
  if (foco) caja.focus({ preventScroll: true });
  cargar({ cambio: true, uso: true });
}


const temaActual = () => document.documentElement.dataset.tema ?? (matchMedia("(prefers-color-scheme: light)").matches ? "dia" : "noche");
function pintarTema() {
  document.querySelector("[data-tema-color]").content = temaActual() === "dia" ? "#e3ebed" : "#0f2029";
  for (const boton of document.querySelectorAll("[data-tema-boton]")) boton.textContent = temaActual() === "dia" ? "Tema oscuro" : "Tema claro";
}
function cambiarTema() {
  const nuevo = temaActual() === "dia" ? "noche" : "dia";
  document.documentElement.dataset.tema = nuevo;
  try {
    localStorage.setItem("muestra-sereno:tema", nuevo);
  } catch {}
  pintarTema();
}


const farol = () => s("svg", { viewBox: "14 6 36 50", width: 22, height: 30, "aria-hidden": "true", clase: "farol" },
  s("path", { d: "M26 14a6 6 0 0 1 12 0", fill: "none", stroke: "currentColor", "stroke-width": 3 }), s("path", { d: "M18 22l5-7h18l5 7zM20 49h24v4H20z", fill: "currentColor" }), s("path", { d: "M20 25h24l-3 21H23z", clase: "luz" }));

function armazon() {
  const enlace = ([id, nombre]) => h("a", { href: `#/${id}`, "data-seccion": id }, nombre);
  const pie = () => [h("button", { type: "button", "data-tema-boton": true, onclick: cambiarTema }), h("button", { type: "button", onclick: () => cerrar() }, "Cerrar sesión")];
  caja = h("main", { id: "contenido", tabindex: "-1", "aria-busy": "true" });
  raiz.replaceChildren(h("div", { clase: "armazon" },
    h("div", { clase: "lateral" }, h("a", { clase: "logo", href: "#/" }, farol(), "Sereno"), h("nav", { "aria-label": "Secciones" }, SECCIONES.map(enlace)), h("div", { clase: "pie-lateral" }, pie())),
    h("div", { clase: "zona-principal" }, h("div", { id: "conexion", role: "status", hidden: true }), caja),
    h("nav", { clase: "barra", "aria-label": "Secciones" }, EN_BARRA.map((id) => h("a", { href: `#/${id}`, "data-seccion": id }, icono(id), SECCIONES.find(([x]) => x === id)[1])),
      h("details", { clase: "mas" }, h("summary", null, icono("mas"), "Más"), h("div", null, SECCIONES.filter(([id]) => !EN_BARRA.includes(id)).map(enlace), pie())))));
  pintarTema();
}

async function conectar() {
  vivo?.abort();
  const mio = new AbortController();
  vivo = mio;
  const conexion = document.getElementById("conexion");
  let cortada = false;
  while (vivo === mio) {
    try {
      await escuchar((evento, tema) => {
        if (vivo !== mio) return;
        if (evento === "fin") return mostrarAcceso();
        if (evento === "leido") return anotarLectura(tema);
        if (evento === "cambio" && actual?.vista.temas.includes(tema)) refrescar();
        if (evento === "listo") {
          conexion.hidden = true;
          if (cortada) cargar();
          cortada = false;
        }
      }, mio.signal);
    } catch {}
    if (vivo !== mio) return;
    cortada = true;
    try {
      const sesion = await leer("/sesion");
      if (vivo !== mio) return;
      if (!sesion.abierta) return mostrarAcceso();
    } catch {
      await avisarCorte(conexion);
    }
    await new Promise((seguir) => setTimeout(seguir, 4000));
  }
}
async function avisarCorte(conexion) {
  const motivo = await sondear();
  if (motivo === "si") return;
  const { titulo, detalle, orden } = explicar(motivo);
  conexion.replaceChildren(h("strong", null, titulo), h("p", null, detalle), ...(orden ? [h("pre", { clase: "orden" }, orden)] : []), h("p", null, `${cuandoFue()} Lo que ves abajo es de esa hora.`));
  if (conexion.hidden) scrollTo(0, 0);
  conexion.hidden = false;
}
function anotarLectura(momento) {
  for (const nodo of document.querySelectorAll("[data-leido]")) nodo.dataset.leido = momento;
}
let espera = null;
const refrescar = () => (espera ??= setTimeout(() => {
  espera = null;
  if (!document.hidden && actual) cargar();
}, 250));


function mostrarAcceso(salio = false) {
  if (!caja && raiz.querySelector(".entrada")) return;
  vivo?.abort();
  vivo = null;
  raiz.replaceChildren(h("p", { clase: "cargando", role: "status" }, "Cargando…"));
  for (const dialogo of document.querySelectorAll("dialog")) dialogo.close();
  olvidarBusqueda();
  olvidarMarcadas();
  caja = null;
  actual = null;
  iniciar({ solo: !salio });
}
async function cerrar(decir = (texto) => aviso(texto, true)) {
  try {
    await salir();
    mostrarAcceso(true);
  } catch (error) {
    decir(error.message);
  }
}

async function iniciar({ solo = true } = {}) {
  try {
    const sesion = await leer("/sesion");
    if (!sesion.abierta) {
      document.title = "Sereno";
      raiz.replaceChildren(acceso(sesion, () => iniciar(), { solo }));
      return;
    }
    SECCIONES = TODAS.filter(([id]) => !((sesion.remoto || sesion.nube) && id === "equipo"));
    armazon();
    if (sesion.remoto || ANGOSTA.matches) bienvenida();
    conectar();
    navegar({ foco: false });
  } catch (error) {
    const motivo = error.estado ? null : await sondear();
    const { titulo, detalle } = motivo && motivo !== "si" ? explicar(motivo) : { titulo: "Sereno no responde", detalle: error.message };
    raiz.replaceChildren(h("main", { clase: "entrada", id: "contenido" }, h("h1", null, titulo), h("p", null, detalle), h("p", null, cuandoFue()), h("p", null, h("button", { type: "button", clase: "boton principal", onclick: () => iniciar() }, "Probar ahora"))));
  }
}

addEventListener("hashchange", () => (location.hash === "#contenido" ? caja?.focus() : navegar()));
addEventListener("sin-sesion", () => mostrarAcceso());
let oculta = null;
document.addEventListener("visibilitychange", () => {
  clearTimeout(oculta);
  if (!caja) return;
  if (document.hidden) {
    oculta = setTimeout(() => {
      vivo?.abort();
      vivo = null;
    }, 20_000);
  }
  else {
    conectar();
    cargar();
  }
});
matchMedia("(prefers-color-scheme: light)").addEventListener("change", pintarTema);
ANGOSTA.addEventListener("change", () => caja && cargar({ cambio: true }));
document.addEventListener("click", (e) => {
  const mas = document.querySelector("details.mas[open]");
  if (mas && !mas.contains(e.target)) mas.open = false;
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    ocultarGlobo();
    const mas = document.querySelector("details.mas[open]");
    if (mas) mas.open = false;
  }
  if (!caja || e.ctrlKey || e.altKey || e.metaKey || e.target.closest?.("input, textarea, select, dialog")) return;
  const seccion = /^[1-9]$/.test(e.key) && SECCIONES[Number(e.key) - 1];
  if (seccion) location.hash = `#/${seccion[0]}`;
});
setInterval(() => {
  for (const nodo of document.querySelectorAll("[data-hace]")) nodo.textContent = hace(Number(nodo.dataset.hace));
}, 30_000);
setInterval(() => {
  for (const nodo of document.querySelectorAll("[data-desde]")) nodo.textContent = transcurrido(nodo.dataset.desde);
  for (const nodo of document.querySelectorAll("[data-leido]")) nodo.textContent = leidoHace(nodo.dataset.leido);
}, 1000);
setInterval(() => !document.hidden && actual?.vista.cadaMinuto && cargar(), 60_000);

iniciar();
