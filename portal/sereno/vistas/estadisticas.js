import { leer } from "../api.js";
import { h } from "../dom.js";
import { cuando, duracion, numero, plural } from "../formato.js";
import { barras, columnas } from "../graficos.js";
import { comoTabla, datos, encabezado, frescura, glifo, plegable, seccion, vacio } from "../piezas.js";

const DISPOSITIVOS = { movil: "Celular", escritorio: "Computador", tablet: "Tablet", desconocido: "Sin identificar" };
const NOMBRES = { taskflow: "TaskFlow", bodeganet: "BodegaNet", rentacar: "Rentacar", modernizador: "Modernizador", reservaya: "ReservaYa", tiendanova: "TiendaNova", snake: "Snake", interrogatorio: "Interrogatorio", datalab: "DataLab", docflow: "DocFlow", cloudops: "CloudOps", labs: "Laboratorios" };
const delDia = (t) => new Date(`${t}T12:00:00`).getTime();

function visitas({ datos: v, ...fuente }) {
  if (!v) return vacio("Todavía sin leer", "Las visitas se guardan en Laboratorios. Sereno las lee cuando esa app ya está despierta, para no encenderla: ocurre cada vez que alguien abre tu portafolio.");
  return [
    h("p", { clase: "frescura" }, h("span", null, "Últimos 30 días. Leído ", cuando(fuente.momento), "; se renueva cuando Laboratorios despierta.")),
    datos(["Páginas vistas", numero(v.vistas)], ["Visitantes", numero(v.visitantes)], ["Páginas por visitante", v.visitantes ? numero(v.vistas / v.visitantes, 1) : "Sin datos"],
      ["Dispositivos", v.dispositivos.map((d) => `${DISPOSITIVOS[d.tipo] ?? d.tipo} ${d.porcentaje} %`).join(", ") || "Sin datos"]),
    v.dias.length > 0 && [columnas(v.dias.map((d) => ({ dia: delDia(d.dia), valor: d.vistas })), { nombre: "Páginas vistas", unidad: (n) => plural(n, "página vista", "páginas vistas") }),
      comoTabla("visitas", ["Día", "Páginas vistas"], [...v.dias].reverse().map((d) => [d.dia, numero(d.vistas)]), "Páginas vistas por día")],
    h("div", { clase: "par aire" },
      v.paginas.length > 0 && plegable("paginas-vistas", "Páginas más vistas", null, barras(v.paginas.map((p) => ({ nombre: p.ruta === "/" ? "Portada" : p.ruta, valor: p.vistas, texto: numero(p.vistas) })))),
      v.clics.length > 0 && plegable("clics", "Apps que más abren", "Clics desde el portafolio.", barras(v.clics.map((c) => ({ nombre: NOMBRES[c.app] ?? c.app, valor: c.clics, texto: numero(c.clics) })))))];
}

const conError = (n, texto) => (n ? h("span", { clase: "estado" }, glifo("caida"), texto) : "Ninguno");
const ficha = (a) => h("li", null, h("h3", null, h("a", { href: `#/apps/${a.id}`, "data-k": `e-${a.id}` }, a.nombre)),
  !a.conDatos ? h("p", { clase: "frescura" }, "Azure aún no entrega datos.")
    : datos(["Peticiones", numero(a.peticiones)], ["Errores del servidor", conError(a.errores, numero(a.errores))],
      ["Demora promedio", a.demora === null ? "Sin datos" : duracion(a.demora)], ["Reinicios", conError(a.reinicios, numero(a.reinicios))],
      ["Encendida", a.encendida ? duracion(a.encendida) : "Nada"], ["Les abrió a", a.abierta?.mediciones ? `${numero(a.abierta.porcentaje, 1)} % de ${numero(a.abierta.mediciones)}` : "Sin datos"]));

export const estadisticas = {
  temas: ["trafico", "visitas", "actividad", "github"],
  cargar: (_, uso) => leer("/estadisticas", { uso }),
  dibujar(d) {
    const total = (campo) => d.apps.reduce((n, a) => n + a[campo], 0);
    return h("div", null,
      encabezado("Estadísticas", "Tu portafolio, tus apps y sus fallas."),
      seccion("Visitas del portafolio", null, visitas(d.visitas)),
      seccion("Uso y fallas de tus apps", "Los últimos 14 días, según Azure. Incluye robots y tus propias visitas. «Les abrió a» lo miden los navegadores de tus visitantes, en 30 días.",
        d.trafico.estado !== "conectado" && frescura(d.trafico),
        datos(["Peticiones", numero(total("peticiones"))], ["Errores del servidor", conError(total("errores"), numero(total("errores")))], ["Pedidos rechazados", numero(total("rechazos"))]),
        h("ul", { clase: "cifras" }, d.apps.map(ficha))),
      seccion("Descargas de Caja", null, d.descargas?.length
        ? h("ul", { clase: "flujos" }, d.descargas.slice(0, 6).map((x) => h("li", null, h("a", { href: x.url }, x.archivo), h("span", null, plural(x.veces, "descarga", "descargas")), cuando(x.momento))))
        : h("p", { clase: "frescura" }, d.descargas ? "Todavía no hay versiones publicadas." : "Se completa cuando GitHub deje leer las versiones.")),
      plegable("alcance", "Qué se mide y qué no", null, h("ul", { clase: "alcance" },
        h("li", null, "Se mide: cada página, atajo e imagen del portafolio, el certificado, el DNS, las pruebas, las respuestas de cada app por código, su demora, sus reinicios y si les abrió a tus visitantes."),
        h("li", null, "Un pedido rechazado (401, 404) casi siempre es un robot o una sesión vencida. Un error del servidor (500 a 599) es una falla de la app y pasa a Problemas desde el tercero en un día."),
        h("li", null, "No se mide: qué hace cada persona dentro de una app, ni un error que solo aparece en la pantalla sin que el servidor falle."),
        )));
  },
};
