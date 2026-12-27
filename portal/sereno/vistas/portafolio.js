import { leer } from "../api.js";
import { h } from "../dom.js";
import { cuando, diasHasta, duracion, fecha, numero, plural } from "../formato.js";
import { accion, CONCLUSIONES, conclusion, datos, encabezado, frescura, marca, plegable, seccion, tabla, vacio } from "../piezas.js";

const TIPOS = { pagina: "Página", atajo: "Atajo", apoyo: "Fuera del buscador" };
const ruta = (url) => {
  const { pathname, hash } = new URL(url);
  return pathname + hash;
};
const listaEnlaces = (lista, forma, tono) => h("ul", { clase: "rotos" }, lista.map((e) => h("li", null,
  h("a", { href: e.url }, e.url.replace(/^https:\/\//, "")), marca(forma, tono, e.detalle), h("small", null, `En ${e.paginas.slice(0, 3).map(ruta).join(", ")}${e.paginas.length > 3 ? ` y ${e.paginas.length - 3} más` : ""}`))));

export const portafolio = {
  temas: ["revision", "github", "dominios", "sitios"],
  cargar: (_, uso) => leer("/portafolio", { uso }),
  dibujar({ sitios, dominios, revision, github, local, portal }) {
    const sitio = sitios.datos?.find((x) => x.dominio === portal);
    const d = dominios.datos?.find((x) => x.dominio === portal);
    const r = revision.datos;
    const leyendo = revision.leyendo && revision.avance;
    return h("div", null,
      encabezado("Portafolio", "Lo que ve un visitante en este momento.",
        h("a", { clase: "boton", href: `https://${portal}/` }, "Abrir"),
        accion("Revisar ahora", "/plataformas/revision/comprobar", { desactivado: revision.leyendo, listo: "Revisión en marcha." })),
      h("p", { clase: "frescura" }, "Al abrirlo, tus apps se despiertan: está hecho así para que las visitas no esperen. «Revisar ahora» no las despierta."),
      datos(
        ["Portada", sitio ? marca(sitio.bien ? "en-linea" : "caida", sitio.bien ? "en-linea" : "caida", sitio.bien ? `Responde en ${duracion(sitio.ms)}` : sitio.detalle) : "Leyendo"],
        ["DNS", d ? (d.dnsEsperado ? marca("bien", "en-linea", "Apunta a GitHub Pages") : marca("aviso", "aviso", d.a ? "No apunta a GitHub Pages" : "Sin respuesta")) : "Leyendo"],
        ["Certificado", d?.certificado ? `${d.certificado.emisor}, vence en ${plural(diasHasta(d.certificado.vence), "día", "días")}` : "Sin datos"],
        ["Dominio", d?.vence ? `Vence el ${fecha(d.vence)}` : "Sin datos"],
        ["Servidores de nombres", d?.ns?.join(", ") ?? "Sin datos"],
        ["Registrador", d?.registrador ?? "Sin datos"]),

      seccion("Enlaces", null,
        leyendo ? h("div", { clase: "avance" }, h("p", null, `Revisando ${revision.avance.fase}: ${revision.avance.listas} de ${revision.avance.total}`), h("progress", { max: revision.avance.total, value: revision.avance.listas, "aria-label": "Avance de la revisión" }))
          : frescura(revision),
        r && [
          r.rotos.length ? listaEnlaces(r.rotos, "caida", "caida") : h("p", { clase: "nada" }, marca("bien", "en-linea", `Ninguno roto, de ${numero(r.total)} revisados.`)),
          r.dudosos.length > 0 && h("details", { "data-k": "dudosos" }, h("summary", null, `${plural(r.dudosos.length, "enlace", "enlaces")} por mirar a mano`), listaEnlaces(r.dudosos, "aviso", "aviso")),
          r.recortado && h("p", { clase: "frescura" }, "El sitio tiene más de lo que esta revisión abarca: se comprobó solo una parte."),
          r.omitidos > 0 && h("p", { clase: "frescura" }, `${plural(r.omitidos, "enlace a tus apps no se abrió", "enlaces a tus apps no se abrieron")}, para no despertarlas.`)]),

      seccion("Pruebas en main", "Los puntos son las últimas ejecuciones, la más nueva a la derecha. Un rombo es una falla; un punto gris, una cancelada.",
        github.estado !== "conectado" && frescura(github),
        github.datos && h("ul", { clase: "flujos" }, github.datos.flujos.map((f) => h("li", null,
          f.url ? h("a", { href: f.url }, f.titulo) : h("span", null, f.titulo), conclusion(f),
          h("span", { clase: "puntos", role: "img", "aria-label": `${f.historial.filter((x) => x.conclusion === "success").length} aprobadas de las últimas ${f.historial.length}` },
            [...f.historial].reverse().map((x) => h("i", { clase: `punto-${CONCLUSIONES[x.conclusion]?.[1] ?? "sin-datos"}` }))),
          h("span", null, f.momento ? cuando(f.momento) : ""))))),

      seccion("Pull requests abiertos", null,
        github.datos ? (github.datos.pr.length ? h("ul", { clase: "flujos" }, github.datos.pr.map((p) => h("li", null, h("a", { href: p.url }, `#${p.numero} ${p.titulo}`), h("span", null, p.borrador ? "Borrador" : "Listo para revisar"), h("span", null, cuando(p.actualizado)))))
          : h("p", { clase: "nada" }, marca("bien", "en-linea", "Ninguno abierto."))) : vacio("Sin datos de GitHub", "Se completa cuando el conector vuelva a leer.")),

      plegable("paginas", "Páginas publicadas", r ? `${r.paginas.filter((p) => p.bien).length} de ${r.paginas.length} responden bien.` : null,
        r ? h("details", { "data-k": "paginas", open: r.paginas.some((p) => !p.bien || p.faltas?.length) }, h("summary", null, "Ver todas"), tabla(["Página", "Tipo", "Estado", "Visitas", "Respuesta", "Peso"],
          r.paginas.map((p) => [h("a", { href: p.url }, ruta(p.url)), TIPOS[p.tipo] ?? "Página", p.faltas?.length ? marca("aviso", "aviso", p.faltas.join(", ")) : p.bien ? marca("bien", "en-linea", "Bien") : marca("caida", "caida", p.detalle ?? `Error ${p.estado}`), p.cuenta ? "Se cuentan" : "No se cuentan", p.ms === null ? "" : duracion(p.ms), p.kb === null ? "" : `${numero(p.kb)} KB`]), "Páginas publicadas"))
          : vacio("Todavía no hay una revisión", "La primera parte sola al abrir el panel.")),

      local && plegable("copia", "Copia de este computador", null, datos(["Rama", local.rama || "Sin rama"], ["Copias de trabajo", numero(local.copias)],
        ["Últimos cambios traídos", local.traido ? cuando(local.traido) : "Sin datos"])));
  },
};
