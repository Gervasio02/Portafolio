// Guía de cada herramienta: una tarea real, paso a paso. Se ofrece, no se
// impone; avanza cuando la persona hace la acción y se pone justo antes de lo
// que explica, dentro de la página, así nunca lo tapa.
import { $, h } from "./comun.js";

/**
 * pasos: [{ titulo, hacer, porque, al, ancla, junto, falta }]
 *   al: suceso que lo completa. ancla: control que se señala.
 *   junto: bloque antes del cual se ubica la guía. falta: qué hacer si no está.
 * vacio(): no hay nada cargado; una guía a medias vuelve al primer paso.
 */
export function crearGuia({ clave, nombre, oferta, pasos, final, sitio, vacio = () => false, lista = false }) {
  const llave = `labs-guia-${clave}`;
  let { estado = "nueva", paso = 0 } = leer();
  const caja = h("aside", { class: "guia", id: "guia", "aria-label": nombre });
  const voz = h("p", { class: "solo-lector", "aria-live": "polite" });
  document.body.append(voz);

  function leer() {
    try {
      const x = JSON.parse(localStorage.getItem(llave)) || {};
      return ["nueva", "abierta", "cerrada", "terminada"].includes(x.estado) && pasos[x.paso] ? x : {};
    } catch {
      return {};
    }
  }
  function cambiar(e, p = paso) {
    estado = e;
    paso = p;
    try {
      localStorage.setItem(llave, JSON.stringify({ estado, paso }));
    } catch {
      /* sin almacenamiento, la guía dura lo que dure la visita */
    }
  }
  const boton = (texto, accion, clase = "discreto") => h("button", { type: "button", class: clase, onclick: accion }, texto);
  const enfocar = () => {
    const titulo = caja.querySelector("h2");
    titulo?.focus({ preventScroll: true });
    aLaVista();
  };
  function aLaVista() {
    const r = caja.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) {
      caja.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  }
  function ir(p, conFoco) {
    if (p >= pasos.length) cambiar("terminada", 0);
    else cambiar("abierta", p);
    colocar();
    const actual = pasos[paso];
    voz.textContent = estado === "terminada" ? final : `Paso ${paso + 1} de ${pasos.length}. ${actual.titulo}. ${actual.hacer}`;
    if (conFoco) enfocar();
    else aLaVista();
  }
  const cerrar = () => {
    const recien = estado !== "abierta";
    cambiar(recien && estado === "terminada" ? "terminada" : "cerrada");
    cerrada = true;
    colocar();
    $("abrir-guia").focus({ preventScroll: true });
  };
  let cerrada = estado === "terminada";

  /** Pinta la guía y la ubica. Se llama cada vez que la herramienta se redibuja. */
  function colocar() {
    document.querySelectorAll(".senalado").forEach((n) => n.classList.remove("senalado"));
    if (estado === "cerrada" || (estado === "terminada" && cerrada)) return caja.remove();
    if (estado === "abierta" && paso > 0 && vacio()) cambiar("abierta", 0);
    const conFoco = caja.contains(document.activeElement);
    const titulo = (t) => h("h2", { tabindex: "-1" }, t);
    let destino = sitio;
    if (estado === "nueva") {
      caja.replaceChildren(titulo(oferta.titulo), h("p", {}, oferta.texto),
        h("div", { class: "fila" }, boton("Empezar la guía", () => ir(0, true), "principal"), boton("Ahora no", cerrar)));
    } else if (estado === "terminada") {
      caja.replaceChildren(titulo("Terminaste"), h("p", {}, final),
        h("div", { class: "fila" }, boton("Cerrar", cerrar), boton("Repetir la guía", () => ir(0, true))));
    } else {
      const p = pasos[paso];
      const ancla = document.querySelector(p.ancla);
      const bloque = document.querySelector(p.junto);
      if (ancla) {
        ancla.classList.add("senalado");
        const plegado = ancla.closest("details");
        if (plegado && !plegado.open && ancla.tagName !== "SUMMARY") plegado.open = true;
        if (bloque) destino = bloque;
      }
      caja.replaceChildren(
        h("p", { class: "cuenta" }, `Paso ${paso + 1} de ${pasos.length}`),
        lista ? h("ol", { class: "consignas" }, pasos.map((x, i) => h("li", { class: i < paso ? "hecho" : null, "aria-current": i === paso ? "step" : null }, x.titulo, i < paso && h("span", { class: "solo-lector" }, " (hecho)")))) : "",
        titulo(p.titulo),
        h("p", { class: "que-hacer" }, ancla ? p.hacer : p.falta || p.hacer),
        h("p", { class: "porque" }, p.porque),
        h("div", { class: "fila" },
          ancla && boton("Muéstrame dónde", () => {
            ancla.scrollIntoView({ block: "center" });
            (ancla.matches("button, a, input, select, textarea, summary") ? ancla : ancla.querySelector("button, input, select, textarea, summary"))?.focus({ preventScroll: true });
          }, "principal"),
          boton("Saltar este paso", () => ir(paso + 1, true)),
          boton("Cerrar la guía", cerrar)));
    }
    if (destino === sitio) sitio.append(caja);
    else destino.before(caja);
    if (conFoco) caja.querySelector("h2").focus({ preventScroll: true });
  }

  const abridor = $("abrir-guia");
  abridor.hidden = false;
  abridor.addEventListener("click", () => {
    cerrada = false;
    ir(estado === "terminada" ? 0 : paso, true);
  });

  return {
    colocar,
    /** La herramienta avisa lo que la persona acaba de hacer. */
    hecho(suceso) {
      if (estado === "abierta" && pasos[paso].al === suceso) ir(paso + 1, false);
    },
  };
}
