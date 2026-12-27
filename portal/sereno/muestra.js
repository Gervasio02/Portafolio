import "./app.js";
import { h } from "./dom.js";
import { abrir, instalar, olvidarGuia } from "./guia.js";
import { aviso, preguntar } from "./piezas.js";
import { rotulo } from "./real.js";
import { alCambiar, estado, reiniciar } from "./simulador.js";
import { iniciar, olvidarMedidas } from "./vivo.js";

const panel = document.getElementById("panel");
const guia = document.getElementById("m-guia");
const deNuevo = document.getElementById("m-reiniciar");

const REALES = new Set(["", "apps", "estadisticas", "portafolio", "mapa", "plataformas"]);
const INVENTADO = { empleo: "Las empresas, los avisos y los correos no existen.", suscripciones: "Los clientes y sus códigos no existen.", problemas: "Es un caso de práctica con una app que no existe.", agentes: "Las cuentas, los planes y el consumo no existen.",
  equipo: "Ningún programa se abre en tu computador.", registro: "Lo de antes de tu visita no ocurrió. Lo que mides ahora sí es de verdad." };
const titulo = document.getElementById("m-que");
const detalle = document.getElementById("m-detalle");
const seccion = () => location.hash.replace(/^#\/?/, "").split("/")[0];
function rotular() {
  const [cual, parte] = location.hash.replace(/^#\/?/, "").split("/");
  const dentro = estado().sesion;
  const real = REALES.has(cual) && parte !== "quillay";
  const nuevo = !dentro ? "Muestra pública." : real ? "Estado real." : "Datos inventados.";
  if (titulo.textContent === nuevo && detalle.dataset.de === cual) return;
  titulo.textContent = nuevo;
  detalle.dataset.de = cual;
  detalle.textContent = !dentro ? "El estado de las apps es real. Los clientes, las postulaciones y las cuentas son inventados."
    : real ? "Lo mide tu navegador ahora. Lo inventado va rotulado aparte." : `${(Object.hasOwn(INVENTADO, cual) && INVENTADO[cual]) || "Esta app no existe: es un caso de práctica."} Lo que pruebes queda solo en este navegador.`;
}
function marcarSeccion() {
  const encabezado = panel.querySelector("main .encabezado > div");
  if (encabezado && Object.hasOwn(INVENTADO, seccion()) && !encabezado.querySelector(".m-rotulo")) encabezado.append(h("p", { clase: "m-bajo-titulo" }, rotulo("Datos inventados")));
}
new MutationObserver(marcarSeccion).observe(panel, { childList: true, subtree: true });
addEventListener("hashchange", rotular);
alCambiar(rotular);

new MutationObserver((cambios) => {
  for (const { addedNodes } of cambios) for (const nodo of addedNodes) if (nodo.matches?.(".aviso:not(.m-real)")) nodo.prepend(h("strong", null, "Simulación. "));
}).observe(document.getElementById("avisos"), { childList: true });

new MutationObserver((cambios) => {
  for (const { addedNodes } of cambios) for (const nodo of addedNodes) if (nodo.matches?.("dialog.dialogo")) [...nodo.querySelectorAll(".acciones")].at(-1)?.before(h("p", { clase: "m-simulado" }, "Es una simulación: nada sale de esta página."));
}).observe(document.body, { childList: true });

function retener(evento) {
  const enlace = evento.target.closest?.("a[data-afuera]");
  if (!enlace) return;
  evento.preventDefault();
  if (evento.type === "auxclick" && evento.button !== 1) return;
  aviso("Este enlace no se abre: la muestra solo lleva a páginas del portafolio.");
}
document.addEventListener("click", retener);
document.addEventListener("auxclick", retener);

guia.addEventListener("click", abrir);
deNuevo.addEventListener("click", async () => {
  if (!(await preguntar({ titulo: "¿Reiniciar la muestra?", detalle: "Vuelve a como estaba al entrar: se pierden tus cambios, lo que midió este navegador y el avance de la guía.", boton: "Reiniciar" }))) return;
  history.replaceState(null, "", "#/");
  reiniciar();
  olvidarMedidas();
  olvidarGuia();
  dispatchEvent(new CustomEvent("sin-sesion"));
  aviso("La muestra quedó como al principio.");
});
deNuevo.hidden = false;
new MutationObserver(() => {
  guia.hidden = !estado().sesion || !panel.querySelector(".armazon");
  rotular();
}).observe(panel, { childList: true });
instalar(panel);
rotular();
iniciar();
