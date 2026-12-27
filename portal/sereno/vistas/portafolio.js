import { h } from "../dom.js";
import { cuando, duracion, hora, numero, plural } from "../formato.js";
import { datos, encabezado, glifo, marca, seccion, tabla, vacio } from "../piezas.js";
import { avisoReal, boton, fechaDe, rotulo, salida } from "../real.js";
import { foto, revisarSitio } from "../vivo.js";

const nombreDe = ({ ruta, titulo }) => titulo.split(/ [·|] /)[0] || (ruta === "" ? "Portada" : ruta);
const APPS = new Set(foto().apps.flatMap((a) => [a.id, ...a.partes.map((p) => p.id)]));
function tipoDe({ ruta, enMapa }) {
  const [primera, segunda] = ruta.split("/");
  return !enMapa ? "Muestra" : primera === "casos" && segunda ? "Caso" : APPS.has(primera) ? "Ficha de app" : "Página";
}
async function revisar() {
  await revisarSitio();
  const { estado, paginas, cortada } = foto().sitio;
  if (cortada) avisoReal("Se cortó la conexión antes de terminar.", "Sin medir. ");
  else if (estado === "listo") avisoReal(`${paginas.filter((p) => p.bien).length} de ${paginas.length} páginas respondieron.`);
  else avisoReal("No se pudo leer el mapa del sitio.", "Sin medir. ");
}

export const portafolio = {
  temas: ["vivo"],
  cargar: async () => {
    const { sitio, novedades } = foto();
    if (!sitio.momento && !sitio.avance && !sitio.cortada && sitio.estado !== "error") revisarSitio();
    return { sitio, novedades };
  },
  dibujar({ sitio, novedades }) {
    const { portada, paginas, avance, rutas } = sitio;
    const malas = paginas.filter((p) => !p.bien);
    const segura = location.protocol === "https:";
    return h("div", null,
      encabezado("Portafolio", "Lo que ve un visitante en este momento.", salida("", "Abrir", { clase: "boton" }), boton("Revisar ahora", revisar, { clave: "revisar", desactivado: Boolean(avance) })),
      h("p", { clase: "frescura" }, rotulo("Estado real", true), h("span", null, "Lo comprueba tu navegador, página por página.")),
      datos(["Portada", portada ? marca(portada.bien ? "en-linea" : "caida", portada.bien ? "en-linea" : "caida", portada.bien ? `Responde en ${duracion(portada.ms)}, ${hora(portada.momento)}` : `Error ${portada.estado}`) : sitio.estado === "leyendo" ? "Midiendo" : "No se pudo medir"],
        ["Conexión", segura ? marca("bien", "en-linea", "Cifrada, con certificado válido") : "Sin cifrar: es una copia local"],
        ["Páginas", sitio.estado === "listo" ? numero(Math.max(rutas.length, paginas.length)) : sitio.estado === "error" ? "No se pudo leer el mapa del sitio" : "Leyendo"],
        ["Último cambio", novedades.notas[0] ? fechaDe(novedades.notas[0].fecha) : novedades.estado === "leyendo" ? "Leyendo" : "Sin datos"]),
      seccion("Páginas", sitio.momento ? `Revisadas a las ${hora(sitio.momento)}.` : null,
        avance ? h("div", { clase: "avance" }, h("p", null, `Revisando ${avance.listas} de ${avance.total}`), h("progress", { max: avance.total, value: avance.listas, "aria-label": "Avance de la revisión" })) : null,
        sitio.estado === "error" && vacio("No se pudo leer el mapa del sitio", "Pasa sin conexión o si abres la muestra fuera del portafolio."),
        !avance && sitio.cortada && h("p", { clase: "frescura" }, glifo("aviso"), h("span", null, `Se cortó la conexión antes de terminar.${paginas.length ? " Lo que ves es de la revisión anterior." : ""} Pulsa «Revisar ahora».`)),
        !avance && paginas.length > 0 && [
          h("p", { clase: "nada" }, malas.length ? marca("caida", "caida", `${plural(malas.length, "página no responde", "páginas no responden")} bien.`) : marca("bien", "en-linea", `Las ${paginas.length} responden bien.`)),
          tabla(["Página", "Tipo", "Dirección", "Estado", "Respuesta", "Peso"], paginas.map((p) => [salida(p.ruta, nombreDe(p)), tipoDe(p), `/${p.ruta}`, p.bien ? marca("bien", "en-linea", "Bien") : marca("caida", "caida", p.estado ? `Error ${p.estado}` : "No respondió"), p.ms === null ? "" : duracion(p.ms), p.kb === null ? "" : `${numero(p.kb)} KB`]), "Páginas publicadas")]),
      seccion("Lo último que se publicó", null, novedades.notas.length
        ? [h("ul", { clase: "flujos" }, novedades.notas.slice(0, 8).map((n) => h("li", null, h("span", null, n.titulo), h("span", null, `Cambio ${n.numero}`), cuando(Date.parse(n.fecha))))), h("p", null, salida("novedades/", "Ver todas las novedades", { clase: "enlace" }))]
        : novedades.estado === "leyendo" ? h("p", { clase: "frescura" }, "Leyendo las novedades.") : vacio("No se pudieron leer las novedades")),
      h("p", { clase: "frescura" }, glifo("nota", "sin-datos"), h("span", null, "El Sereno real mira además el DNS, la fecha del certificado y del dominio, los enlaces a otros sitios y las pruebas de cada cambio. Un navegador no puede consultarlos.")));
  },
};
