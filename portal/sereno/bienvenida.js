import { h, s } from "./dom.js";

const DURACION = 2400;
const NOMBRE = "invitado";
export const saludo = (hora = new Date().getHours()) => (hora >= 5 && hora < 12 ? "Buenos días" : hora >= 12 && hora < 20 ? "Buenas tardes" : "Buenas noches");

let frase = null;
export function contar({ agente, atencion, apps }) {
  if (!frase) return;
  const ayuda = agente.abiertos.filter((i) => i.estado === "ayuda").length + atencion.filter((a) => a.gravedad === 1 && a.quien === "gervasio").length;
  const enCurso = agente.abiertos.filter((i) => i.gravedad < 3).length;
  frase.textContent = ayuda ? `Te necesito en ${ayuda === 1 ? "una cosa" : `${ayuda} cosas`}.`
    : enCurso ? `Hay ${enCurso === 1 ? "un problema" : `${enCurso} problemas`} ${agente.atento ? "en manos del agente" : "por resolver"}.`
      : apps.every((a) => a.estado === "sin-datos") ? "Leyendo cómo están tus apps." : "Todo sereno por acá.";
}

export function bienvenida() {
  try {
    if (sessionStorage.getItem("muestra-sereno:saludado")) return;
    sessionStorage.setItem("muestra-sereno:saludado", "1");
  } catch {}
  frase = h("p", null, "Reviso cómo está todo.");
  const nodo = h("div", { clase: "bienvenida", role: "status" },
    s("svg", { viewBox: "14 6 36 50", width: 72, height: 100, "aria-hidden": "true" },
      s("path", { d: "M26 14a6 6 0 0 1 12 0", fill: "none", stroke: "currentColor", "stroke-width": 3 }), s("path", { d: "M18 22l5-7h18l5 7zM20 49h24v4H20z", fill: "currentColor" }), s("path", { d: "M20 25h24l-3 21H23z", clase: "llama" })),
    h("strong", null, `${saludo()}, ${NOMBRE}`), frase);
  const cerrar = () => {
    clearTimeout(reloj);
    frase = null;
    nodo.classList.add("sale");
    setTimeout(() => nodo.remove(), 260);
  };
  const reloj = setTimeout(cerrar, DURACION);
  nodo.addEventListener("click", cerrar);
  document.body.append(nodo);
}
