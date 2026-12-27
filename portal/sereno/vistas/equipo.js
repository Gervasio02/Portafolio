import { leer } from "../api.js";
import { h } from "../dom.js";
import { cuando, numero } from "../formato.js";
import { accion, encabezado, marca, seccion, vacio } from "../piezas.js";

const GB = 1024 ** 3;
const situacion = (app) => {
  if (app.estado?.startsWith("no inició") || app.estado?.startsWith("se cerró")) return marca("caida", "caida", app.estado);
  if (app.estado && app.estado !== "lista") return marca("despertando", "despertando", app.estado[0].toUpperCase() + app.estado.slice(1));
  if (app.abierta) return marca("en-linea", "en-linea", "En marcha");
  return marca("dormida", "dormida", "Detenida");
};
const origen = (app) => {
  if (app.abierta && !app.copia) return "La abrió otro programa";
  if (app.copia && !app.propia) return `Levantada desde ${app.copia}`;
  if (!app.preparada && !app.abierta) return "Falta prepararla en esta copia";
  return "";
};

export const equipo = {
  temas: ["locales"],
  cadaMinuto: true,
  cargar: (_, uso) => leer("/locales", { uso }),
  dibujar(e) {
    if (!e.disponible) return h("div", null, encabezado("Este PC"), vacio("No encontré el lanzador", "Falta scripts/local/levantar.mjs en esta copia del repositorio."));
    const libre = e.memoria.libre / GB;
    const enCurso = e.tarea && !e.tarea.fin;
    const elegibles = e.apps.filter((a) => !a.abierta && a.preparada);
    const sinPreparar = e.apps.filter((a) => !a.preparada);
    const elegidas = () => [...document.querySelectorAll("input[name=app]:checked")].map((c) => c.value);
    return h("div", null,
      encabezado("Este PC", `Las apps en tu computador, para desarrollar. Copia: ${e.copia}.`,
        e.propia ? accion("Detener todas", "/locales/detener", {
          desactivado: enCurso, confirmar: { titulo: "¿Detener las apps de este PC?", detalle: "Se cierran las apps que levantó esta copia y su base de datos local. Los datos se conservan.", boton: "Detener todas" }, listo: "Deteniendo las apps.",
        }) : accion("Levantar elegidas", "/locales/levantar", { clase: "boton principal", desactivado: enCurso || !elegibles.length, cuerpo: () => ({ apps: elegidas() }), listo: "Levantando las apps. Puede tardar un par de minutos." })),
      h("div", { clase: "memoria" }, h("p", null, `Memoria libre: ${numero(libre, 1)} de ${numero(e.memoria.total / GB)} GB`),
        h("div", { clase: libre < 2 ? "medidor poca" : "medidor", "aria-hidden": "true" }, h("i", { estilo: { width: `${(e.memoria.libre / e.memoria.total) * 100}%` } })),
        libre < 2 && h("p", { clase: "frescura" }, "Queda poca memoria: levanta de a una o dos.")),
      e.tarea && h("p", { clase: "frescura" }, h("span", null, `${e.tarea.accion === "levantar" ? "Levantar" : "Detener"} ${e.tarea.apps.join(", ")}: ${e.tarea.resultado}, `, cuando(e.tarea.fin ?? e.tarea.inicio), "."), e.tarea.detalle && h("pre", null, e.tarea.detalle)),
      h("ul", { clase: "equipo" }, e.apps.map((app) => h("li", null,
        h("label", null, h("input", { type: "checkbox", name: "app", value: app.id, "data-k": `c-${app.id}`, disabled: !elegibles.includes(app) || e.propia || enCurso }), h("strong", null, app.nombre)),
        h("span", { clase: "puerto" }, `puerto ${app.puerto}`), situacion(app), h("small", null, origen(app)),
        app.abierta ? h("a", { clase: "boton", href: app.url, "aria-label": `Abrir ${app.nombre} en este PC` }, "Abrir") : h("span")))),
      sinPreparar.length > 0 && seccion("Preparar por primera vez", "Instala, compila y crea datos ficticios. Tarda varios minutos, por eso se hace desde una terminal, en la carpeta del repositorio.",
        h("pre", { clase: "orden" }, `node scripts/local/levantar.mjs preparar ${sinPreparar.length === e.apps.length ? "" : sinPreparar.map((a) => a.id).join(" ")}`.trim())),
      h("p", { clase: "frescura" }, "El lanzador maneja un solo grupo a la vez: para cambiar qué apps están abiertas, detén todas y elige de nuevo."));
  },
};
