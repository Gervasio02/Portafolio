import "./app.js";
import { APPS } from "./datos.js";
import { h } from "./dom.js";
import { abrir, instalar, olvidarGuia } from "./guia.js";
import { aviso, preguntar } from "./piezas.js";
import { estado, reiniciar } from "./simulador.js";

const panel = document.getElementById("panel");
const guia = document.getElementById("m-guia");
const deNuevo = document.getElementById("m-reiniciar");

new MutationObserver((cambios) => {
  for (const { addedNodes } of cambios) for (const nodo of addedNodes) if (nodo.matches?.(".aviso")) nodo.prepend(h("strong", null, "Simulación. "));
}).observe(document.getElementById("avisos"), { childList: true });

new MutationObserver((cambios) => {
  for (const { addedNodes } of cambios) for (const nodo of addedNodes) if (nodo.matches?.("dialog.dialogo")) [...nodo.querySelectorAll(".acciones")].at(-1)?.before(h("p", { clase: "m-simulado" }, "Es una simulación: nada sale de esta página."));
}).observe(document.body, { childList: true });

function retener(evento) {
  const enlace = evento.target.closest?.("a[data-afuera]");
  if (!enlace) return;
  evento.preventDefault();
  if (evento.type === "auxclick" && evento.button !== 1) return;
  const app = APPS.find((a) => a.url === enlace.dataset.afuera);
  aviso(app ? `Aquí se abriría ${app.nombre}. La app de verdad está en el portafolio.` : "Este enlace no se abre: en la muestra nada lleva a otro sitio.");
}
document.addEventListener("click", retener);
document.addEventListener("auxclick", retener);

guia.addEventListener("click", abrir);
deNuevo.addEventListener("click", async () => {
  if (!(await preguntar({ titulo: "¿Reiniciar la muestra?", detalle: "Vuelve a como estaba al entrar: se pierden tus cambios y el avance de la guía.", boton: "Reiniciar" }))) return;
  history.replaceState(null, "", "#/");
  reiniciar();
  olvidarGuia();
  dispatchEvent(new CustomEvent("sin-sesion"));
  aviso("La muestra quedó como al principio.");
});
deNuevo.hidden = false;
new MutationObserver(() => (guia.hidden = !estado().sesion || !panel.querySelector(".armazon"))).observe(panel, { childList: true });
instalar(panel);
