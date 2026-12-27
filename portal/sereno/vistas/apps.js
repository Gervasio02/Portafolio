import { leer } from "../api.js";
import { h } from "../dom.js";
import { duracion, fechaHora, hora, numero, plural } from "../formato.js";
import { barras, columnas, linea } from "../graficos.js";
import { accion, comoTabla, controles as deSereno, datos, encabezado, estado, plegable, seccion, vacio } from "../piezas.js";
import { abrirApp, breve, controles, cuandoSeMidio, delDia, dicho, leyendaTira, medirAhora, NOTA, rotulo, salida, tira } from "../real.js";
import { PRACTICA } from "../datos.js";
import { foto, unaApp } from "../vivo.js";

const enTreinta = (s, h30) => (!s ? (h30.estado === "leyendo" ? "Leyendo" : "Sin datos") : s.mediciones ? `${numero(s.porcentaje, 1)} % de ${plural(s.mediciones, "medición", "mediciones")}` : "Sin mediciones");

export const apps = {
  temas: ["vivo", "practica"],
  cargar: async () => ({ real: foto(), practica: (await leer("/practica")).app }),
  dibujar({ real, practica }) {
    const { historial } = real;
    return h("div", null,
      encabezado("Apps", ["Las que están publicadas, medidas desde tu navegador. La tira muestra 30 días de mediciones de visitantes. ", NOTA], medirAhora("boton")),
      h("p", { clase: "frescura" }, rotulo("Estado real", true), h("span", null, cuandoSeMidio(real))),
      h("ul", { clase: "fichas" }, real.apps.map((a) => h("li", { clase: `ficha es-${a.estado === "con-error" ? "caida" : a.estado}` },
        h("div", { clase: "cabeza" }, h("h2", null, h("a", { href: `#/apps/${a.id}`, "data-k": `ficha-${a.id}` }, a.nombre)), estado(a.estado)),
        h("p", null, a.partes.length ? `Reúne ${listar(a.partes.map((p) => p.nombre))}. ${a.stack.join(", ")}` : a.stack.join(", ")),
        h("div", { clase: "m-medida" }, dicho(a)),
        tira(a.nombre, historial.servicios[a.id], historial),
        datos(["Respondió en 30 días", enTreinta(historial.servicios[a.id], historial)], ["Respuesta habitual", historial.servicios[a.id]?.mediana ? duracion(historial.servicios[a.id].mediana) : "Sin datos"]),
        h("div", { clase: "acciones" }, h("div", { clase: "acciones" }, controles(a)), h("a", { clase: "enlace", href: `#/apps/${a.id}`, "aria-label": `Ver detalle de ${a.nombre}` }, "Ver detalle"))))),
      h("div", { clase: "pie-franja m-leyenda" }, leyendaTira()),
      h("section", { clase: "seccion m-inventado" }, h("div", { clase: "titulo" }, h("h2", null, "Caso de práctica"), h("p", null, rotulo("App inventada"), " Sirve para ver una falla completa sin decir que una app de verdad se cayó.")),
        h("ul", { clase: "fichas" }, h("li", { clase: `ficha es-${practica.estado}` },
          h("div", { clase: "cabeza" }, h("h2", null, h("a", { href: `#/apps/${practica.id}`, "data-k": `ficha-${practica.id}` }, practica.nombre)), estado(practica.estado)),
          h("p", null, practica.tipo), h("div", { clase: "m-medida" }, practica.detalle),
          h("div", { clase: "acciones" }, h("div", { clase: "acciones" }, botones(practica)), h("a", { clase: "enlace", href: `#/apps/${practica.id}`, "aria-label": `Ver detalle de ${practica.nombre}` }, "Ver detalle"))))));
  },
};
const listar = (nombres) => new Intl.ListFormat("es", { type: "conjunction" }).format(nombres);
const botones = (a) => [deSereno(a)].flat().filter((n) => !n || n.dataset?.k !== `abrir-${a.id}`);

const volver = () => h("p", { clase: "volver" }, h("a", { href: "#/apps" }, "Todas las apps"));
function dePractica(a) {
  const tibias = a.medidas.filter((m) => m.motivo === "latido");
  const arranques = a.medidas.filter((m) => m.motivo === "despertar").slice(-8).reverse();
  return h("div", null, volver(), encabezado(a.nombre, a.tipo, botones(a)),
    h("p", { clase: "frescura" }, rotulo("App inventada"), h("span", null, "Todo lo de esta ficha es simulado, también las cifras.")),
    h("p", { clase: "situacion" }, estado(a.estado), h("span", null, a.detalle)),
    seccion("Respuesta con la app encendida", "Se mide solo cuando lo pides.",
      a.estado === "en-linea" && h("p", { clase: "medir" }, accion("Medir ahora", `/apps/${a.id}/medir`, { listo: "Respuesta medida, con un número inventado." })),
      tibias.length > 1 ? h("div", { clase: "m-ancho" }, linea(tibias, { nombre: "Tiempo de respuesta inventado" })) : tibias.length ? vacio(`Una sola medición: ${duracion(tibias[0].ms)}`, "El gráfico aparece desde la segunda.") : vacio("Sin mediciones", "Cuando esté encendida, pulsa «Medir ahora».")),
    arranques.length > 0 && seccion("Cuánto tarda en encender", null, barras(arranques.map((m) => ({ nombre: fechaHora(m.momento), valor: m.ms, texto: duracion(m.ms) })))));
}

function deVerdad({ app: a, historial, sitio }) {
  const s = historial.servicios[a.id];
  const caso = sitio.rutas.find((r) => r === `${a.id}/` || r === `casos/${a.id}/`);
  return h("div", null, volver(), encabezado(a.nombre, a.stack.join(", "), controles(a)),
    h("p", { clase: "situacion" }, estado(a.estado), h("span", null, dicho(a))),
    h("p", { clase: "frescura" }, rotulo("Estado real", true), h("span", null, NOTA)),
    datos(["Ahora", breve(a)], ["Respondió en 30 días", enTreinta(s, historial)], ["Respuesta habitual", s?.mediana ? duracion(s.mediana) : "Sin datos"], ["Veces que estaba dormida", s ? numero(s.frios) : "Sin datos"]),
    seccion("Últimos 30 días", "Cada visita al portafolio aporta una medición. Un día vacío es un día sin visitas, no una falla.",
      s ? [tira(a.nombre, s, historial), h("div", { clase: "pie-franja" }, leyendaTira()),
        s.mediciones > 0 && [h("h3", { clase: "m-subtitulo" }, "Mediciones por día"), columnas(s.dias.map((d) => ({ dia: delDia(d.dia), valor: d.mediciones })), { nombre: "Mediciones", unidad: (n) => plural(n, "medición", "mediciones") }),
          comoTabla("dias", ["Día", "Mediciones", "Con respuesta"], s.dias.filter((d) => d.mediciones).reverse().map((d) => [d.dia, numero(d.mediciones), numero(d.ok)]), "Mediciones por día")]]
        : vacio(historial.estado === "leyendo" ? "Leyendo el historial" : "No se pudo leer el historial", "Lo guarda Laboratorios: llega apenas esa app responde.")),
    seccion("Lo que midió este navegador", "Se guarda solo aquí y se borra con «Reiniciar».",
      a.medidas.length > 1 ? [h("div", { clase: "m-ancho" }, linea(a.medidas, { nombre: "Tiempo de respuesta" })), comoTabla("latidos", ["Momento", "Respuesta"], [...a.medidas].reverse().map((m) => [fechaHora(m.momento), duracion(m.ms)]), "Mediciones de este navegador")]
        : vacio(a.medidas.length ? `Una sola medición: ${duracion(a.medidas[0].ms)}, a las ${hora(a.medidas[0].momento)}` : "Sin mediciones todavía", "El gráfico aparece desde la segunda.")),
    plegable("enlaces", "Enlaces", null, h("ul", { clase: "enlaces" }, (a.partes.length ? a.partes : [a]).map((p) => h("li", null, abrirApp(p.id, `Abrir ${p.nombre}`))), caso && h("li", null, salida(caso, "Cómo está hecha")))),
    plegable("solo-real", "Lo que solo ve el Sereno real", null, h("p", { clase: "frescura" }, "Copias encendidas, versión publicada, errores del servidor y pruebas de cada cambio. Eso pide permisos que un visitante no tiene, así que aquí no se inventa.")));
}

export const app = {
  temas: ["vivo", "practica"],
  cargar: async (id) => {
    if (id === PRACTICA.id) return { practica: (await leer("/practica")).app };
    const { historial, sitio } = foto();
    return unaApp(id) ? { app: unaApp(id), historial, sitio } : leer(`/apps/${id}`);
  },
  dibujar: (d) => (d.practica ? dePractica(d.practica) : deVerdad(d)),
};
