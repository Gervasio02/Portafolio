import { leer } from "../api.js";
import { h } from "../dom.js";
import { cuando, dia, duracion, fechaHora, numero, plural } from "../formato.js";
import { barras, carril, columnas, encendida, leyenda, linea, unir } from "../graficos.js";
import { accion, comoTabla, conclusion, controles, datos, encabezado, estado, estadoLeido, frescura, plegable, seccion, vacio } from "../piezas.js";

const TRAMO = 15 * 60_000;
const corto = (sha) => sha.slice(0, 7);

function version(app) {
  if (!app.version) return "Sin datos";
  const { sha, pendientes } = app.version;
  if (pendientes === null) return `${corto(sha)}, sin comparar`;
  return `${corto(sha)}, ${pendientes ? plural(pendientes, "cambio sin publicar", "cambios sin publicar") : "al día con main"}`;
}
const respuesta = ({ medicion }) => (!medicion ? "Sin medir todavía"
  : medicion.bien ? [duracion(medicion.ms), medicion.motivo === "despertar" ? " al encender, " : ", ", cuando(medicion.momento)] : ["No respondió, ", cuando(medicion.momento)]);
const pruebas = (lista) => {
  const conResultado = lista.filter((p) => p.conclusion || p.estado !== "completed");
  if (!conResultado.length) return "Sin datos";
  return conclusion(conResultado.find((p) => p.conclusion && p.conclusion !== "success") ?? conResultado[0]);
};

export const apps = {
  temas: ["apps", "azure", "estados", "github", "actividad"],
  cargar: async (_, uso) => {
    const [resumen, actividad] = await Promise.all([leer("/resumen", { uso }), leer("/actividad?horas=168")]);
    return { resumen, actividad };
  },
  dibujar({ resumen, actividad }) {
    const { desde, hasta, tramo } = actividad;
    const azure = resumen.fuentes.find((f) => f.id === "azure");
    const dormidas = resumen.apps.filter((a) => a.estado === "dormida").length;
    return h("div", null,
      encabezado("Apps", "Las que publicas en Azure. El carril muestra los últimos 7 días. Ninguna se enciende si no lo pides.",
        dormidas > 0 && accion("Encender las dormidas", "/apps/encender", {
          confirmar: { titulo: `¿Encender ${plural(dormidas, "app", "apps")}?`, detalle: "Las que apagaste siguen apagadas. Cada una se vuelve a dormir a los 5 minutos sin visitas.", boton: "Encender" },
          listo: (r) => `Encendiendo ${plural(r.encendiendo, "app", "apps")}.`,
        })),
      azure.estado === "conectado" ? h("p", { clase: "frescura" }, estadoLeido(azure)) : frescura(azure),
      h("ul", { clase: "fichas" }, resumen.apps.map((app) => {
        const dato = actividad.apps.find((a) => a.id === app.id);
        const bloques = unir(dato.tramos, tramo, desde, hasta);
        return h("li", { clase: `ficha es-${app.estado}` },
          h("div", { clase: "cabeza" }, h("h2", null, h("a", { href: `#/apps/${app.id}`, "data-k": `ficha-${app.id}` }, app.nombre)), estado(app.estado)),
          h("p", null, app.stack.join(", ")),
          carril(app.nombre, bloques, desde, hasta, dato.fallas, false),
          datos(["Respuesta", respuesta(app)], ["Versión", version(app)], ["Pruebas", pruebas(app.pruebas)],
            ["Encendida esta semana", bloques.length ? duracion(encendida(bloques)) : "Sin datos"]),
          h("div", { clase: "acciones" }, h("div", { clase: "acciones" }, controles(app)), h("a", { clase: "enlace", href: `#/apps/${app.id}`, "aria-label": `Ver detalle de ${app.nombre}` }, "Ver detalle")));
      })));
  },
};

function dias(actividad, cantidad) {
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  return Array.from({ length: cantidad }, (_, i) => {
    const inicio = new Date(hoy);
    inicio.setDate(hoy.getDate() - i);
    const fin = new Date(inicio);
    fin.setDate(inicio.getDate() + 1);
    const [a, b] = [inicio.getTime(), fin.getTime()];
    const propios = actividad.filter((t) => t.inicio >= a - TRAMO && t.inicio < b);
    const delDia = propios.filter((t) => t.inicio >= a && t.peticiones !== null);
    return { inicio: a, fin: b, bloques: unir(propios, TRAMO, a, b), peticiones: delDia.length ? delDia.reduce((n, t) => n + t.peticiones, 0) : null };
  });
}

export const app = {
  temas: ["apps", "azure", "estados", "github", "actividad"],
  cargar: (id, uso) => leer(`/apps/${id}`, { uso }),
  dibujar(a) {
    const calendario = dias(a.actividad, 14);
    const conDatos = calendario.some((d) => d.bloques.length);
    const tibias = a.mediciones.filter((m) => m.bien && m.motivo === "latido");
    const arranques = a.mediciones.filter((m) => m.motivo === "despertar").slice(-8).reverse();
    const github = a.repo ? `https://github.com/${a.repo}` : null;
    return h("div", null,
      h("p", { clase: "volver" }, h("a", { href: "#/apps" }, "Todas las apps")),
      encabezado(a.nombre, a.stack.join(", "), controles(a)),
      h("p", { clase: "situacion" }, estado(a.estado), h("span", null, a.detalle)),
      datos(["Respuesta", respuesta(a)], ["Versión publicada", version(a)],
        ["Desplegada", a.desplegada ? cuando(a.desplegada) : "Sin datos"],
        ["Copias encendidas", a.azure ? (a.azure.maximo ? `${a.azure.replicas} de ${a.azure.maximo}` : String(a.azure.replicas)) : "Sin datos"],
        ["Recursos", a.azure?.cpu ? `${numero(a.azure.cpu, 2)} CPU, ${numero(parseFloat(a.azure.memoria), 1)} GB` : "Sin datos"],
        ["Datos", a.azure?.cpu ? (a.azure.usaBase ? "PostgreSQL en Azure" : "Dentro del contenedor") : "Sin datos"]),
      a.version?.titulo && h("p", { clase: "commit" }, "Último cambio publicado: ", github ? h("a", { href: `${github}/commit/${a.version.sha}` }, a.version.titulo) : a.version.titulo),

      seccion("Cuándo estuvo encendida", "Cada fila es un día, de medianoche a medianoche.",
        a.fuentes.actividad.estado !== "conectado" && frescura(a.fuentes.actividad),
        conDatos
          ? h("div", { clase: "franja dias" }, calendario.map((d) => h("div", { clase: "fila" }, h("span", { clase: "nombre" }, dia(d.inicio)),
            carril(dia(d.inicio), d.bloques, d.inicio, d.fin), h("span", { clase: "total" }, d.bloques.length ? encendida(d.bloques) ? duracion(encendida(d.bloques)) : "nada" : "sin datos"))),
          h("div", { clase: "fila cabeza" }, h("span"), h("div", { clase: "eje", "aria-hidden": "true" }, [6, 12, 18].map((n) => h("span", { estilo: { left: `${(n / 24) * 100}%` } }, `${n} h`))), h("span")),
          h("div", { clase: "pie-franja" }, leyenda(),
            comoTabla("sueno", ["Día", "Encendida", "Peticiones"], calendario.map((d) => [dia(d.inicio), d.bloques.length ? duracion(encendida(d.bloques)) : "Sin datos", d.peticiones === null ? "Sin datos" : numero(d.peticiones)]), "Actividad por día")))
          : vacio("Aún no hay historial", "Aparece cuando Azure entrega sus métricas.")),

      h("div", { clase: "par" },
        plegable("respuesta", "Respuesta con la app encendida", "Se mide solo cuando lo pides: medir es una visita y la mantiene despierta 5 minutos más.",
          a.estado === "en-linea" && h("p", { clase: "medir" }, accion("Medir ahora", `/apps/${a.id}/medir`, { listo: "Respuesta medida." })),
          tibias.length > 1 ? [linea(tibias, { nombre: "Tiempo de respuesta" }),
            comoTabla("latidos", ["Momento", "Respuesta"], tibias.slice(-20).reverse().map((m) => [fechaHora(m.momento), duracion(m.ms)]), "Últimas mediciones")]
            : tibias.length ? vacio(`Una sola medición: ${duracion(tibias[0].ms)}`, "El gráfico aparece desde la segunda.")
              : vacio("Sin mediciones", "Enciende la app y pulsa «Medir ahora».")),
        plegable("arranque", "Cuánto tarda en encender", "Desde que pulsas Encender hasta su primera respuesta.",
          arranques.length ? barras(arranques.map((m) => ({ nombre: fechaHora(m.momento), valor: m.ms, texto: m.bien ? duracion(m.ms) : "falló" })))
            : vacio("Nunca la has encendido desde aquí", "Cada vez que lo hagas, queda anotado cuánto tardó."))),

      plegable("peticiones", "Peticiones por día", "Todas las que recibió, según Azure.",
        calendario.some((d) => d.peticiones !== null)
          ? columnas([...calendario].reverse().map((d) => ({ dia: d.inicio, valor: d.peticiones })), { nombre: "Peticiones", unidad: (n) => plural(n, "petición", "peticiones") })
          : vacio("Sin datos de peticiones")),

      plegable("pruebas", "Pruebas en main", null,
        a.fuentes.github.estado !== "conectado" && frescura(a.fuentes.github),
        a.historialPruebas.length ? h("ul", { clase: "flujos" }, a.historialPruebas.map((f) => h("li", null, h("a", { href: f.url ?? "#/portafolio" }, f.titulo), conclusion(f), h("span", null, f.momento ? cuando(f.momento) : ""))))
          : a.fuentes.github.estado === "conectado" && vacio("Esta app no tiene flujos de GitHub Actions")),

      plegable("enlaces", "Enlaces", null, h("ul", { clase: "enlaces" },
        a.partes.length ? a.partes.map((p) => h("li", null, h("a", { href: p.url }, p.nombre))) : h("li", null, h("a", { href: a.url }, "App publicada")),
        h("li", null, h("a", { href: a.salud }, "Ruta de salud"), " (abrirla también la despierta)"),
        github && [h("li", null, h("a", { href: `${github}/tree/main/${a.carpeta}` }, "Código en GitHub")), h("li", null, h("a", { href: `${github}/actions` }, "GitHub Actions"))],
        h("li", null, h("a", { href: "https://portal.azure.com/#browse/Microsoft.App%2FcontainerApps" }, "Container Apps en Azure")))));
  },
};
