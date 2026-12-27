import { h, s } from "./dom.js";
import { FALLA } from "./datos.js";
import { guardarEn, leerDe } from "./memoria.js";
import { alCambiar, estado, prepararFalla } from "./simulador.js";

const caso = () => estado().problemas.find((p) => p.clave === FALLA.clave);
const en = (ruta) => (location.hash || "#/") === ruta;
const menu = (seccion) => [`.lateral a[data-seccion="${seccion}"]`, `.barra > a[data-seccion="${seccion}"]`, ".mas > summary"];

const PARADAS = [
  {
    titulo: "Mira qué dice la ronda", lista: () => en("#/problemas"),
    texto: "Vivero Quillay, una app inventada, dejó de responder. En el panel real este aviso va arriba de todo, para verlo sin buscar. Pulsa «Ver».",
    donde: () => (en("#/") ? ['[data-k="ver-problemas"]'] : menu("")),
  },
  {
    titulo: "Avísale al agente", lista: () => caso()?.estado !== "detectado",
    texto: "Pulsa «Enviar al agente ahora». Recibe la falla con lo que Sereno alcanzó a ver, así no parte de cero.",
    donde: () => (en("#/problemas") ? ['[data-k="/problemas/enviar"]'] : menu("problemas")),
  },
  {
    titulo: "Sigue lo que va haciendo", lista: () => ["comprobando", "resuelto"].includes(caso()?.estado),
    texto: "El agente anota cada avance: qué leyó, qué encontró y qué hizo. Puede reiniciar la app, pero para publicar un cambio tiene que pedir permiso. Tarda unos segundos.",
    donde: () => (en("#/problemas") ? [".pasos", ".problemas"] : menu("problemas")),
  },
  {
    titulo: "Compruébalo tú", lista: ({ desde }) => estado().practica.medidas.some((m) => m.motivo === "latido" && m.momento > desde),
    texto: "Que el agente diga «listo» no basta. Abre Vivero Quillay y pulsa «Medir ahora»: si contesta, Sereno cierra el problema.",
    donde: () => (en("#/apps/quillay") ? ['[data-k="/apps/quillay/medir"]'] : en("#/problemas") ? ['.problemas a[href="#/apps/quillay"]', ...menu("apps")] : en("#/apps") ? ['[data-k="ficha-quillay"]'] : en("#/") ? ['[data-k="fila-quillay"]'] : menu("apps")),
  },
  {
    titulo: "Vuelve a Hoy", lista: () => en("#/") && caso()?.estado === "resuelto",
    texto: "En el caso de práctica ya no debería estar el aviso rojo. En su lugar queda qué falló y cómo se arregló, para no tener que recordarlo.",
    donde: () => (en("#/") ? [".alerta.resuelta"] : menu("")),
  },
  {
    titulo: "Revisa el registro", lista: () => en("#/registro"),
    texto: "Abre Registro. Ahí queda la hora de cada paso, lo que hiciste tú y lo que Sereno notó solo. Sirve cuando la misma falla vuelve.",
    donde: () => [...menu("registro").slice(0, 1), '.mas[open] a[data-seccion="registro"]', ".mas > summary"],
  },
];

const INICIO = { modo: "ofrecida", parada: 0, desde: 0 };
const guardada = leerDe("guia");
let g = ["ofrecida", "en-ronda", "pausada", "cerrada", "terminada"].includes(guardada?.modo) && PARADAS[guardada.parada] && Number.isFinite(guardada.desde) ? guardada : INICIO;
const guardar = () => guardarEn("guia", g);
const nodo = h("section", { clase: "m-guia", id: "m-ronda", "aria-labelledby": "m-parada", tabindex: "-1" });
const voz = h("p", { clase: "oculto", role: "status" });
const boton = (texto, alTocar, clase = "enlace-boton") => h("button", { type: "button", clase, onclick: alTocar }, texto);

const farol = (clase) => s("svg", { viewBox: "14 6 36 50", "aria-hidden": "true", clase },
  s("path", { d: "M26 14a6 6 0 0 1 12 0", fill: "none", stroke: "currentColor", "stroke-width": 3 }), s("path", { d: "M18 22l5-7h18l5 7zM20 49h24v4H20z", fill: "currentColor" }), s("path", { d: "M20 25h24l-3 21H23z", clase: "m-llama" }));
const camino = (hasta) => h("ol", { clase: "m-camino", "aria-hidden": "true" }, PARADAS.map((_, i) => h("li", { clase: i < hasta ? "m-prendido" : i === hasta ? "m-actual" : null }, farol())));


function ir(parada) {
  g = { modo: "en-ronda", parada, desde: Date.now() };
  guardar();
  pintar();
  if (nodo.getBoundingClientRect().top < 0 || nodo.getBoundingClientRect().top > innerHeight - 120) nodo.scrollIntoView({ block: "start" });
}
export function empezar() {
  prepararFalla();
  if (!en("#/")) location.hash = "#/";
  ir(0);
  nodo.focus({ preventScroll: true });
}
function dejar(modo) {
  g = { ...g, modo };
  guardar();
  pintar();
  document.getElementById("m-guia").focus();
}
export function abrir() {
  if (g.modo === "pausada") g.modo = "en-ronda";
  else if (g.modo !== "en-ronda") {
    g = INICIO;
    if (!en("#/")) location.hash = "#/";
  }
  guardar();
  pintar();
  revisar();
  nodo.scrollIntoView({ block: "start" });
  nodo.focus({ preventScroll: true });
}
export function olvidarGuia() {
  g = INICIO;
  guardar();
  pintar();
}

function buscar() {
  for (const cual of PARADAS[g.parada]?.donde() ?? []) {
    const hallado = document.querySelector(cual);
    if (!hallado) continue;
    const cerrado = hallado.closest("details:not([open])");
    const visible = cerrado && hallado.parentElement !== cerrado ? cerrado.querySelector("summary") : hallado;
    if (visible.getClientRects().length) return visible;
  }
  return null;
}
function senalar() {
  const aqui = g.modo === "en-ronda" && estado().sesion ? buscar() : null;
  for (const otro of document.querySelectorAll(".m-aqui")) if (otro !== aqui) otro.classList.remove("m-aqui");
  aqui?.classList.add("m-aqui");
  return aqui;
}
function mostrar() {
  let aqui = senalar();
  if (aqui?.matches(".plegable > summary")) {
    aqui.parentElement.open = true;
    aqui = senalar();
  }
  if (!aqui) return;
  aqui.scrollIntoView({ block: "center" });
  if (!aqui.matches("a, button, summary")) aqui.setAttribute("tabindex", "-1");
  aqui.focus({ preventScroll: true });
}


function pintar() {
  nodo.hidden = ["pausada", "cerrada"].includes(g.modo) || (g.modo === "ofrecida" && !en("#/"));
  if (nodo.hidden) nodo.replaceChildren();
  else if (g.modo === "ofrecida") {
    nodo.replaceChildren(camino(-1), h("div", { clase: "m-dicho" }, h("h2", { id: "m-parada" }, "¿Hacemos una ronda?"), h("p", null, "Es un caso de práctica con una app inventada que acaba de fallar. En seis paradas la encuentras, se la pasas al agente, compruebas el arreglo y cierras el caso. Las apps de verdad no se tocan.")),
      h("div", { clase: "m-botones" }, boton("Empezar la ronda", empezar, "boton principal"), boton("Prefiero mirar por mi cuenta", () => dejar("cerrada"))));
  } else if (g.modo === "terminada") {
    nodo.replaceChildren(camino(PARADAS.length), h("div", { clase: "m-dicho" }, h("h2", { id: "m-parada" }, "Ronda terminada, todo sereno"), h("p", null, "Viste una falla de práctica completa: se detectó, se reparó, la comprobaste y quedó anotada. Si quieres seguir, en Empleo puedes conversar con el agente que prepara postulaciones.")),
      h("div", { clase: "m-botones" }, h("a", { clase: "boton", href: "#/empleo" }, "Ir a Empleo"), boton("Repetir la ronda", empezar), boton("Cerrar", () => dejar("cerrada"))));
  } else {
    const { titulo, texto } = PARADAS[g.parada];
    const perdida = caso()?.estado === "solo";
    nodo.replaceChildren(camino(g.parada), h("div", { clase: "m-dicho" }, h("h2", { id: "m-parada" }, h("span", null, `Parada ${g.parada + 1} de ${PARADAS.length}. `), titulo),
      h("p", null, perdida ? "Apagaste Vivero Quillay y el problema se cerró solo. Repite la ronda para verlo completo." : texto)),
    h("div", { clase: "m-botones" }, perdida ? boton("Repetir la ronda", empezar, "boton") : boton("Mostrar dónde", mostrar, "boton"), boton("Saltar parada", () => avanzar()), boton("Seguir después", () => dejar("pausada"))));
  }
  if (!nodo.hidden) voz.textContent = nodo.querySelector(".m-dicho").innerText;
  senalar();
}
function avanzar() {
  if (g.parada + 1 < PARADAS.length) return ir(g.parada + 1);
  g = { modo: "terminada", parada: 0, desde: 0 };
  guardar();
  pintar();
}
let visto = null;
function revisar() {
  if (g.modo !== "en-ronda" || !estado().sesion) return;
  if (PARADAS[g.parada].lista(g)) return avanzar();
  if (visto !== caso()?.estado) pintar();
  visto = caso()?.estado;
}

export function instalar(panel) {
  document.body.append(voz);
  let pedido = 0;
  const alDia = () => {
    pedido ||= requestAnimationFrame(() => {
      pedido = 0;
      const zona = panel.querySelector(".zona-principal");
      if (zona && nodo.parentElement !== zona) {
        zona.prepend(nodo);
        pintar();
      }
      senalar();
    });
  };
  new MutationObserver(alDia).observe(panel, { childList: true, subtree: true });
  alCambiar(() => queueMicrotask(revisar));
  addEventListener("hashchange", () => {
    if (g.modo === "ofrecida") pintar();
    queueMicrotask(revisar);
  });
  document.addEventListener("toggle", alDia, true);
  addEventListener("resize", alDia);
  alDia();
}
