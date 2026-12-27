import { leer } from "../api.js";
import { h } from "../dom.js";
import { diaLargo, hora } from "../formato.js";
import { encabezado, marca, vacio } from "../piezas.js";

const TONOS = { hecho: ["bien", "en-linea", "Hecho"], falló: ["caida", "caida", "Falló"], "en curso": ["despertando", "despertando", "En curso"], interrumpida: ["aviso", "aviso", "Interrumpida"] };
let filtro = "";

export const registro = {
  temas: ["apps", "azure", "github", "locales", "revision", "suscripciones"],
  cargar: (_, uso) => leer(`/registro${filtro ? `?tipo=${filtro}` : ""}`, { uso }),
  dibujar(filas, { recargar }) {
    const dias = Map.groupBy(filas, (f) => diaLargo(f.momento));
    const opcion = (valor, texto) => h("button", { type: "button", "data-k": `f-${valor}`, "aria-pressed": String(filtro === valor), onclick: () => {
      filtro = valor;
      recargar();
    } }, texto);
    const lista = h("div", null, [...dias].map(([dia, suyas]) => h("section", { clase: "dia" }, h("h2", null, dia), h("ol", null, suyas.map(fila)))));
    const mas = filas.length === 50 && h("button", { type: "button", clase: "boton", "data-k": "mas", onclick: async (e) => {
      const siguientes = await leer(`/registro?antes=${filas.at(-1).id}${filtro ? `&tipo=${filtro}` : ""}`);
      filas.push(...siguientes);
      lista.append(h("section", { clase: "dia" }, h("ol", null, siguientes.map((f) => fila(f, true)))));
      if (siguientes.length < 50) e.target.remove();
    } }, "Ver anteriores");
    return h("div", null,
      encabezado("Registro", "Lo que hiciste desde el panel y lo que el panel notó por su cuenta. Lo que mides o enciendes ahora es de verdad; lo anterior a tu visita es inventado."),
      h("div", { clase: "filtros", role: "group", "aria-label": "Filtrar" }, opcion("", "Todo"), opcion("accion", "Mis acciones"), opcion("suceso", "Sucesos")),
      filas.length ? [lista, mas] : vacio("Nada anotado todavía", "Aquí queda, por ejemplo, cada vez que enciendes o apagas una app."));
  },
};

const fila = (f, conDia = false) => {
  const [forma, tono, texto] = TONOS[f.resultado] ?? TONOS.hecho;
  return h("li", null, h("time", { datetime: new Date(f.momento).toISOString() }, conDia === true ? `${new Date(f.momento).toLocaleDateString("es-CL")} ${hora(f.momento)}` : hora(f.momento)),
    h("strong", null, f.titulo), f.tipo === "accion" ? marca(forma, tono, texto) : h("span", { clase: "estado" }, "Lo notó el panel"), f.detalle && h("p", null, f.detalle));
};
