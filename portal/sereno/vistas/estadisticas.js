import { h } from "../dom.js";
import { duracion, hora, numero, plural } from "../formato.js";
import { barras, columnas } from "../graficos.js";
import { comoTabla, datos, encabezado, estado, frescura, plegable, seccion, vacio } from "../piezas.js";
import { cuandoSeMidio, delDia, medirAhora, NOTA, rotulo, salida } from "../real.js";
import { foto } from "../vivo.js";

const MES = new Intl.DateTimeFormat("es-CL", { month: "long", year: "numeric" });
function porMes(notas) {
  const cuenta = Map.groupBy(notas, (n) => MES.format(Date.parse(n.fecha)));
  return [...cuenta].map(([nombre, lista]) => ({ nombre, valor: lista.length, texto: numero(lista.length) })).slice(0, 6);
}

export const estadisticas = {
  temas: ["vivo"],
  cargar: async () => foto(),
  dibujar(real) {
    const { apps, historial, novedades, sitio } = real;
    const vivas = apps.filter((a) => a.estado === "en-linea").sort((a, b) => a.ms - b.ms);
    const s = Object.values(historial.servicios);
    const total = (campo) => s.reduce((n, x) => n + x[campo], 0);
    const dias = (s[0]?.dias ?? []).map((d, i) => ({ dia: delDia(d.dia), valor: s.reduce((n, x) => n + (x.dias[i]?.mediciones ?? 0), 0) }));
    const ok = s.reduce((n, x) => n + x.dias.reduce((k, d) => k + d.ok, 0), 0);
    return h("div", null,
      encabezado("Estadísticas", "Cómo responden las apps de este portafolio, con datos públicos.", medirAhora("boton")),
      h("p", { clase: "frescura" }, rotulo("Estado real", true), h("span", null, `${cuandoSeMidio(real)} ${NOTA}`)),
      seccion("Respuesta de ahora", "Lo que tardó cada app en contestarle a tu navegador, ya despierta.",
        vivas.length ? barras(vivas.map((a) => ({ nombre: a.nombre, valor: a.ms, texto: duracion(a.ms) }))) : vacio("Todavía no responde ninguna", "La primera medición puede tardar un minuto."),
        apps.length > vivas.length && h("ul", { clase: "flujos" }, apps.filter((a) => a.estado !== "en-linea").map((a) => h("li", null, h("a", { href: `#/apps/${a.id}` }, a.nombre), estado(a.estado), h("span", null, a.momento ? hora(a.momento) : ""))))),
      seccion("Últimos 30 días", "Cada visita al portafolio aporta una medición por app.",
        historial.estado !== "listo" ? vacio(historial.estado === "leyendo" ? "Leyendo el historial" : "No se pudo leer el historial", "Lo guarda Laboratorios: llega apenas esa app responde.") : [
          h("p", { clase: "frescura" }, `Leído a las ${hora(historial.momento)}.`),
          datos(["Mediciones", numero(total("mediciones"))], ["Con respuesta", total("mediciones") ? `${numero((ok / total("mediciones")) * 100, 1)} %` : "Sin datos"], ["Veces que una app estaba dormida", numero(total("frios"))]),
          columnas(dias, { nombre: "Mediciones", unidad: (n) => plural(n, "medición", "mediciones") }),
          comoTabla("mediciones", ["Día", "Mediciones"], [...historial.servicios.labs?.dias ?? []].map((d, i) => [d.dia, numero(dias[i]?.valor ?? 0)]).reverse(), "Mediciones por día"),
          h("ul", { clase: "cifras" }, apps.map((a) => {
            const x = historial.servicios[a.id];
            return h("li", null, h("h3", null, h("a", { href: `#/apps/${a.id}`, "data-k": `e-${a.id}` }, a.nombre)), !x?.mediciones ? h("p", { clase: "frescura" }, "Sin mediciones en estos 30 días.")
              : datos(["Respondió", `${numero(x.porcentaje, 1)} %`], ["Mediciones", numero(x.mediciones)], ["Respuesta habitual", x.mediana === null ? "Sin datos" : duracion(x.mediana)], ["Estaba dormida", plural(x.frios, "vez", "veces")]));
          }))]),
      seccion("Cambios publicados", null, novedades.notas.length ? barras(porMes(novedades.notas)) : novedades.estado === "leyendo" ? frescura({ estado: "leyendo" }) : vacio("No se pudieron leer las novedades")),
      plegable("alcance", "Qué se mide y qué no", null, h("ul", { clase: "alcance" },
        h("li", null, "Se mide: si cada app responde, cuánto demora, su historial de 30 días y lo que se publica."),
        h("li", null, "Las visitas del portafolio están en su propia página", sitio.rutas.includes("metricas/") ? [": ", salida("metricas/", "Métricas")] : "", "."),
        h("li", null, "El Sereno real suma lo que ve Azure: peticiones, errores del servidor, reinicios y horas encendida. Esos datos no son públicos."))));
  },
};
