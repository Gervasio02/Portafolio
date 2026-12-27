import { h } from "./dom.js";
import { dia, duracion, hora, numero, plural, transcurrido } from "./formato.js";
import { comoTabla, conGlobo, glifo, preguntar } from "./piezas.js";
import { anotarReal } from "./simulador.js";
import { LIMITE, medirTodas, medirUna } from "./vivo.js";

export const NOTA = "Consultar una app desde el navegador la despierta. El Sereno real lee su estado en Azure, sin despertarla.";

export function salida(ruta, texto, atributos = {}) {
  const nodo = h("a", { "data-sale": true, ...atributos }, texto);
  if (/^[\w./-]*(?:\?app=[a-z]+)?$/.test(ruta)) nodo.setAttribute("href", `../${ruta}`);
  return nodo;
}
export const abrirApp = (id, texto, atributos) => salida(`cargando/?app=${id}`, texto, atributos);

export function avisoReal(texto, rotulo = "Medición real. ") {
  const nodo = h("p", { clase: "aviso m-real" }, h("strong", null, rotulo), texto);
  document.getElementById("avisos").replaceChildren(nodo);
  setTimeout(() => nodo.remove(), 7000);
}
export function boton(texto, hacer, { clase = "boton", clave, descripcion, desactivado = false } = {}) {
  const nodo = h("button", { type: "button", clase, "data-k": clave, "aria-label": descripcion, disabled: desactivado }, texto);
  nodo.addEventListener("click", async () => {
    nodo.disabled = true;
    await hacer();
    nodo.disabled = false;
  });
  return nodo;
}

export function dicho(a) {
  const aLas = a.momento ? ` a las ${hora(a.momento)}` : "";
  if (a.estado === "en-linea") return `Respondió en ${duracion(a.ms)}${aLas}.${a.arranque ? ` La primera vez tardó ${numero(a.arranque / 1000)} s: lo más probable es que estuviera dormida.` : ""}`;
  if (a.estado === "comprobando") return "Esperando su respuesta. Si estaba dormida, puede tardar un minuto.";
  if (a.estado === "tarda") return `Pasaron ${LIMITE / 1000} s sin respuesta${aLas}. Se vuelve a intentar solo.`;
  if (a.estado === "con-error") return `Respondió con el error ${a.codigo}${aLas}.`;
  if (a.estado === "no-responde") return `La consulta falló${aLas}, aunque el portafolio sí respondió. Se vuelve a intentar solo.`;
  return "No hubo conexión para medirla. Se vuelve a intentar solo.";
}
export const breve = (a) => (a.estado === "en-linea" ? [duracion(a.ms), `, ${hora(a.momento)}`] : a.estado === "comprobando" ? "Esperando" : a.momento ? hora(a.momento) : "Sin medir");

async function probar(a, orden) {
  const r = await medirUna(a.id);
  const texto = r.estado === "en-linea" ? `${a.nombre} respondió en ${duracion(r.ms)}.` : `${a.nombre}: ${dicho(r)}`;
  anotarReal(`${orden} ${a.nombre}`, `Medición real. ${dicho(r)}`, r.estado === "en-linea" ? "hecho" : "falló");
  avisoReal(texto);
}
async function apagar(a) {
  if (!(await preguntar({ titulo: `¿Apagar ${a.nombre}?`, detalle: `En el Sereno real dejaría de abrir para todos hasta volver a encenderla. Desde esta muestra no se puede: ${a.nombre} sigue como está.`, boton: "Simular el apagado" }))) return;
  anotarReal(`Apagar ${a.nombre}`, "Simulado: la app de verdad no se tocó.");
  avisoReal(`${a.nombre} no se apagó: sigue como estaba.`, "Simulado. ");
}
export function controles(a, { corto = false } = {}) {
  if (a.estado === "comprobando") return h("span", { clase: "contador", "data-desde": a.desde }, transcurrido(a.desde));
  const viva = a.estado === "en-linea";
  const medir = viva ? boton("Medir", () => probar(a, "Medir"), { clave: `medir-${a.id}`, descripcion: `Medir ${a.nombre}` })
    : boton("Encender", () => probar(a, "Encender"), { clase: "boton encender", clave: `encender-${a.id}`, descripcion: `Encender ${a.nombre}` });
  if (corto) return medir;
  return [viva && !a.partes.length && abrirApp(a.id, "Abrir", { clase: "boton", "aria-label": `Abrir ${a.nombre}`, "data-k": `abrir-${a.id}` }), medir,
    viva && boton("Apagar", () => apagar(a), { clase: "boton apagar", clave: `apagar-${a.id}`, descripcion: `Apagar ${a.nombre}, simulado` })];
}
export const medirAhora = (clase = "enlace-boton") => boton("Medir ahora", async () => {
  const lista = await medirTodas();
  const bien = lista.filter((a) => a.estado === "en-linea").length;
  avisoReal(`${bien} de ${lista.length} apps respondieron.`);
}, { clase, clave: "medir-todas" });

export function cuandoSeMidio({ apps, enPausa, enLinea }) {
  const ultima = Math.max(...apps.map((a) => a.momento ?? 0));
  if (!enLinea) return "Sin conexión: no se puede medir.";
  if (!ultima) return "Primera medición en curso.";
  return `Medido a las ${hora(ultima)}. ${enPausa ? "En pausa: sigue apenas toques la página." : "Se repite cada minuto mientras miras."}`;
}


export const delDia = (t) => new Date(`${t}T12:00:00`).getTime();
const fallas = (d) => d.mediciones - d.ok;
export function tira(nombre, servicio, historial) {
  if (!servicio) return h("p", { clase: "m-sin-tira" }, historial.estado === "leyendo" ? "Leyendo el historial de 30 días" : "No se pudo leer el historial");
  return h("div", { clase: "m-tira", role: "img", "aria-label": `${nombre}, últimos 30 días: ${servicio.mediciones ? `respondió ${numero(servicio.porcentaje, 1)} % de ${plural(servicio.mediciones, "medición", "mediciones")}` : "sin mediciones"}.` },
    servicio.dias.map((d) => conGlobo(h("i", { clase: !d.mediciones ? null : fallas(d) ? "m-con-falla" : "m-bien" }),
      () => [dia(delDia(d.dia)), !d.mediciones ? "Nadie la midió ese día" : `${d.ok} de ${plural(d.mediciones, "medición", "mediciones")} con respuesta`])));
}
export const leyendaTira = () => h("ul", { clase: "leyenda" }, h("li", null, h("i", { clase: "muestra bloque" }), "Respondió siempre"), h("li", null, h("i", { clase: "muestra m-m-falla" }), "Alguna vez no respondió"), h("li", null, h("i", { clase: "muestra reposo" }), "Nadie la midió"));
export const tablaTira = (clave, apps, { servicios }) => comoTabla(clave, ["App", "Mediciones", "Con respuesta", "Respuesta habitual", "Veces que estaba dormida"], apps.map((a) => {
  const s = servicios[a.id];
  return [a.nombre, ...(s?.mediciones ? [numero(s.mediciones), `${numero(s.porcentaje, 1)} %`, s.mediana === null ? "Sin datos" : duracion(s.mediana), numero(s.frios)] : ["0", "Sin datos", "Sin datos", "Sin datos"])];
}), "Historial público de 30 días");

export const rotulo = (texto, real = false) => h("span", { clase: real ? "m-rotulo m-es-real" : "m-rotulo" }, glifo(real ? "en-linea" : "nota", real ? "en-linea" : "sin-datos"), texto);
export const fechaDe = (t) => dia(Date.parse(t));
