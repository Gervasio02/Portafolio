import { enviar } from "./api.js";
import { h, s } from "./dom.js";
import { cuando, leidoHace, transcurrido } from "./formato.js";

export const ESTADOS = {
  "en-linea": "Encendida", dormida: "Durmiendo", apagada: "Apagada", despertando: "Encendiendo", apagando: "Apagando", caida: "Caída", "sin-datos": "Sin datos",
  comprobando: "Comprobando", tarda: "Tarda en responder", "no-responde": "No respondió", "con-error": "Responde con error", "sin-medir": "No se pudo medir",
};

const giro = () => [s("circle", { cx: 8, cy: 8, r: 5.2, fill: "none", stroke: "currentColor", "stroke-width": 1.8 }), s("path", { d: "M8 2.800a5.200 5.200 0 0 1 0 10.400z", clase: "gira" })];
const FORMAS = {
  "en-linea": () => s("circle", { cx: 8, cy: 8, r: 6 }),
  dormida: () => s("path", { d: "M10.500 2.300A6 6 0 1 0 13.700 10 5 5 0 0 1 10.500 2.300z" }),
  despertando: giro,
  apagando: giro,
  apagada: () => s("path", { d: "M7.100 1.500h1.800v6H7.100zM4.700 3.300l1 1.500a4.200 4.200 0 1 0 4.600 0l1-1.500a6 6 0 1 1-6.600 0z" }),
  caida: () => s("path", { d: "M8 1.500 15 14H1zM7.200 6v4h1.600V6zm0 5v1.600h1.600V11z", "fill-rule": "evenodd" }),
  "sin-datos": () => s("circle", { cx: 8, cy: 8, r: 5.2, fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-dasharray": "2.500 2.500" }),
  bien: () => s("path", { d: "M6.300 12.800 1.800 8.300l1.500-1.500 3 3 6.400-6.400 1.500 1.500z" }),
  aviso: () => s("path", { d: "M8 1 15 8l-7 7-7-7zM7.200 4.600v4h1.600v-4zm0 5.200v1.600h1.600V9.800z", "fill-rule": "evenodd" }),
  nota: () => s("circle", { cx: 8, cy: 8, r: 3.2 }),
};
Object.assign(FORMAS, { comprobando: giro, tarda: FORMAS.aviso, "no-responde": FORMAS.aviso, "con-error": FORMAS.caida, "sin-medir": FORMAS["sin-datos"] });
export const glifo = (forma, tono = forma) =>
  s("svg", { viewBox: "0 0 16 16", width: 16, height: 16, "aria-hidden": "true", clase: `glifo tono-${tono}` }, FORMAS[forma]());

export const estado = (id) => h("span", { clase: "estado" }, glifo(id), ESTADOS[id]);
export const marca = (forma, tono, texto) => h("span", { clase: "estado" }, glifo(forma, tono), texto);

export function aviso(texto, malo = false) {
  const nodo = h("p", { clase: malo ? "aviso malo" : "aviso" }, texto);
  document.getElementById("avisos").replaceChildren(nodo);
  setTimeout(() => nodo.remove(), malo ? 9000 : 5000);
}

export function accion(texto, ruta, { clase = "boton", cuerpo, listo, siFalla, clave = ruta, desactivado = false, descripcion, confirmar } = {}) {
  const boton = h("button", { type: "button", clase, "data-k": clave, disabled: desactivado, "aria-label": descripcion }, texto);
  boton.addEventListener("click", async () => {
    if (confirmar && !(await preguntar(confirmar))) return;
    boton.disabled = true;
    try {
      const respuesta = await enviar(ruta, typeof cuerpo === "function" ? cuerpo() : cuerpo);
      if (listo) aviso(typeof listo === "function" ? listo(respuesta) : listo);
    } catch (error) {
      aviso(siFalla?.(error) ?? error.message, true);
    } finally {
      boton.disabled = false;
    }
  });
  return boton;
}

export const estadoLeido = (azure) => h("span", { clase: "leido" },
  azure.momento ? h("span", null, "Estado leído ", h("span", { "data-leido": azure.momento }, leidoHace(azure.momento)), ".") : h("span", null, "Leyendo Azure…"),
  accion("Actualizar ahora", "/estado/actualizar", { clase: "enlace-boton", listo: "Estado al día." }));

export function formulario({ titulo, detalle, campos, boton = "Guardar", ruta, preparar = (d) => d, listo, extra }) {
  const error = h("p", { clase: "error", role: "alert" });
  const guardar = h("button", { type: "submit", clase: "boton principal" }, boton);
  const dialogo = h("dialog", { clase: "dialogo", "aria-labelledby": "dialogo-titulo" });
  const form = h("form", { novalidate: true, clase: "campos" },
    h("h2", { id: "dialogo-titulo" }, titulo), detalle && h("p", null, detalle),
    campos.map(({ nombre, texto, ayuda, opciones, valor, ...resto }) => h("div", { clase: resto.corto ? "campo corto" : "campo" },
      h("label", { for: `f-${nombre}` }, texto),
      opciones ? h("select", { id: `f-${nombre}`, name: nombre }, opciones.map(([v, t]) => h("option", { value: v, selected: v === valor }, t)))
        : h("input", { id: `f-${nombre}`, name: nombre, type: resto.tipo ?? "text", value: valor ?? "", inputmode: resto.teclado, maxlength: resto.largo, autocomplete: "off", "aria-describedby": ayuda ? `a-${nombre}` : null }),
      ayuda && h("small", { id: `a-${nombre}` }, ayuda))),
    error, h("div", { clase: "acciones" }, extra?.(() => dialogo.close()), h("button", { type: "button", clase: "boton", onclick: () => dialogo.close() }, "Cancelar"), guardar));
  form.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    guardar.disabled = true;
    error.textContent = "";
    try {
      await enviar(ruta, preparar(Object.fromEntries(new FormData(form))));
      dialogo.close();
      listo();
    } catch (falla) {
      error.textContent = falla.message;
    } finally {
      guardar.disabled = false;
    }
  });
  dialogo.append(form);
  dialogo.addEventListener("close", () => dialogo.remove());
  document.body.append(dialogo);
  dialogo.showModal();
}

export function preguntar({ titulo, detalle, boton }) {
  return new Promise((resolver) => {
    const dialogo = h("dialog", { clase: "dialogo", "aria-labelledby": "dialogo-titulo" },
      h("form", { method: "dialog" },
        h("h2", { id: "dialogo-titulo" }, titulo), h("p", null, detalle),
        h("div", { clase: "acciones" },
          h("button", { clase: "boton", value: "no" }, "Cancelar"),
          h("button", { clase: "boton principal", value: "si" }, boton))));
    dialogo.addEventListener("close", () => {
      resolver(dialogo.returnValue === "si");
      dialogo.remove();
    });
    document.body.append(dialogo);
    dialogo.showModal();
  });
}

const encender = (app, clase = "boton encender") => accion("Encender", `/apps/${app.id}/encender`, { clase, descripcion: `Encender ${app.nombre}` });
const apagar = (app) => accion("Apagar", `/apps/${app.id}/apagar`, {
  clase: "boton apagar", descripcion: `Apagar ${app.nombre}`,
  confirmar: { titulo: `¿Apagar ${app.nombre}?`, detalle: "Dejará de abrir para todos, también desde tu portafolio, hasta que la enciendas. Si solo quieres que descanse, no hace falta: se duerme sola a los 5 minutos sin visitas.", boton: "Apagar" },
});
export function controles(app, { breve = false } = {}) {
  if (["despertando", "apagando"].includes(app.estado)) {
    const desde = app.despertando?.inicio ?? Date.now();
    return h("span", { clase: "contador", "data-desde": desde }, transcurrido(desde));
  }
  const encendida = app.estado === "en-linea";
  if (breve) return encendida ? apagar(app) : encender(app);
  return [
    encendida ? h("a", { clase: "boton", href: app.url, "data-k": `abrir-${app.id}`, "aria-label": `Abrir ${app.nombre}` }, "Abrir") : encender(app),
    app.estado !== "apagada" && apagar(app),
  ];
}

export const vacio = (titulo, detalle, ...extra) => h("div", { clase: "vacio" }, h("p", null, h("strong", null, titulo)), detalle && h("p", null, detalle), ...extra);
export const encabezado = (titulo, detalle, ...acciones) =>
  h("header", { clase: "encabezado" }, h("div", null, h("h1", null, titulo), detalle && h("p", null, detalle)), acciones.length > 0 && h("div", { clase: "acciones" }, acciones));
export const seccion = (titulo, detalle, ...hijos) =>
  h("section", { clase: "seccion" }, h("div", { clase: "titulo" }, h("h2", null, titulo), detalle && h("p", null, detalle)), ...hijos);
export const ANGOSTA = globalThis.matchMedia?.("(max-width: 860px)") ?? { matches: false };
export const plegable = (clave, titulo, detalle, ...hijos) => (!ANGOSTA.matches ? seccion(titulo, detalle, ...hijos)
  : h("details", { clase: "plegable", "data-k": `s-${clave}` }, h("summary", null, h("h2", null, titulo)), detalle && h("p", { clase: "frescura" }, detalle), ...hijos));
export const datos = (...pares) => h("dl", { clase: "datos" }, pares.filter(Boolean).map(([nombre, valor]) => h("div", null, h("dt", null, nombre), h("dd", null, valor))));
export const tabla = (titulos, filas, resumen) =>
  h("div", { clase: "tabla", tabindex: 0, role: "region", "aria-label": resumen },
    h("table", null, h("caption", { clase: "oculto" }, resumen), h("thead", null, h("tr", null, titulos.map((t) => h("th", { scope: "col" }, t)))),
      h("tbody", null, filas.map((fila) => h("tr", null, fila.map((celda, i) => (i ? h("td", null, celda) : h("th", { scope: "row" }, celda))))))));
export const comoTabla = (clave, ...partes) => h("details", { clase: "como-tabla", "data-k": clave }, h("summary", null, "Ver como tabla"), tabla(...partes));

export function frescura(fuente) {
  if (fuente.estado === "error") {
    return h("p", { clase: "frescura" }, glifo("aviso"), h("span", null, fuente.error, fuente.momento ? [" Lo que ves es de ", cuando(fuente.momento), "."] : ""));
  }
  if (fuente.estado === "sin-conectar") return h("p", { clase: "frescura" }, glifo("sin-datos"), h("span", null, fuente.motivo));
  return h("p", { clase: "frescura" }, h("span", null, fuente.momento ? ["Leído ", cuando(fuente.momento), fuente.leyendo ? ". Actualizando…" : "."] : "Leyendo por primera vez…"));
}

export const CONCLUSIONES = {
  success: ["bien", "en-linea", "Aprobadas"], failure: ["caida", "caida", "Fallaron"], cancelled: ["nota", "sin-datos", "Canceladas"],
  timed_out: ["caida", "caida", "Sin terminar a tiempo"], startup_failure: ["caida", "caida", "No partieron"], skipped: ["nota", "sin-datos", "Omitidas"],
};
export const conclusion = (flujo) => {
  if (flujo.estado && flujo.estado !== "completed") return marca("despertando", "despertando", "En curso");
  const [forma, tono, texto] = CONCLUSIONES[flujo.conclusion] ?? ["sin-datos", "sin-datos", "Sin ejecuciones"];
  return marca(forma, tono, texto);
};


let globo = null;
export function mostrarGlobo(x, y, lineas) {
  globo ??= document.body.appendChild(h("div", { clase: "globo", "aria-hidden": "true" }));
  globo.replaceChildren(...lineas.map((linea, i) => h(i ? "span" : "strong", null, linea)));
  globo.hidden = false;
  const { width, height } = globo.getBoundingClientRect();
  globo.style.left = `${Math.min(Math.max(8, x - width / 2), innerWidth - width - 8)}px`;
  globo.style.top = `${y - height - 12 < 8 ? y + 18 : y - height - 12}px`;
}
export const ocultarGlobo = () => globo && (globo.hidden = true);
export const conGlobo = (nodo, lineas) => {
  nodo.addEventListener("pointermove", (e) => {
    const texto = lineas(e);
    if (texto) mostrarGlobo(e.clientX, e.clientY, texto);
    else ocultarGlobo();
  });
  nodo.addEventListener("pointerleave", ocultarGlobo);
  return nodo;
};
