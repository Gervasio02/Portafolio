import { leer } from "../api.js";
import { h } from "../dom.js";
import { diasHasta, duracion, hora, plural } from "../formato.js";
import { carril, completar, ejeHoras, encendida, leyenda, unir } from "../graficos.js";
import { accion, comoTabla, controles, estado, estadoLeido, ESTADOS, frescura, glifo, marca, seccion, vacio } from "../piezas.js";
import { enPalabras, situacion } from "./problemas.js";

function ronda({ apps, atencion, conexiones }) {
  const urgentes = atencion.filter((a) => a.gravedad === 1);
  const pronto = atencion.filter((a) => a.gravedad === 2);
  const lahora = `Son las ${hora(Date.now())}`;
  if (urgentes.length === 1) return `${lahora} y ${urgentes[0].titulo.replace(/^(El|La|Los|Las|Este|Sin) /, (t) => t.toLowerCase())}.`;
  if (urgentes.length) return `${lahora} y hay ${urgentes.length} cosas urgentes.`;
  const volviendo = conexiones.filter((c) => c.estado === "reconectando");
  if (volviendo.length) return `${lahora} y ${volviendo[0].id === "internet" ? "estoy sin internet" : `me estoy reconectando con ${volviendo[0].nombre}`}.`;
  if (apps.every((a) => a.estado === "sin-datos")) return `${lahora} y todavía no sé cómo están tus apps.`;
  if (pronto.length) return `${lahora}. Todo funciona, con ${plural(pronto.length, "cosa", "cosas")} por revisar.`;
  return `${lahora} y todo sereno.`;
}

function recuento(apps) {
  const cuenta = (id) => apps.filter((a) => a.estado === id).length;
  const partes = [["en-linea", "encendidas"], ["despertando", "encendiendo"], ["apagando", "apagando"], ["dormida", "durmiendo"], ["apagada", "apagadas"], ["caida", "con falla"], ["sin-datos", "sin datos"]]
    .filter(([id]) => cuenta(id)).map(([id, texto]) => `${cuenta(id)} ${cuenta(id) === 1 ? texto.replace(/das$/, "da") : texto}`);
  return partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}` : partes[0];
}

function franja(apps, actividad, azure) {
  const { desde, hasta, tramo } = actividad;
  const filas = apps.map((app) => {
    const dato = actividad.apps.find((a) => a.id === app.id);
    const tramos = azure.estado === "conectado" ? completar(dato.tramos, { estado: app.estado, respuestas: dato.respuestas }, tramo, hasta) : dato.tramos;
    return { app, bloques: unir(tramos, tramo, desde, hasta), fallas: dato.fallas };
  });
  return h("div", { clase: "franja" },
    h("div", { clase: "fila cabeza" }, h("span"), ejeHoras(desde, hasta), h("span")),
    filas.map(({ app, bloques, fallas }) => h("div", { clase: `fila es-${app.estado}` },
      h("a", { clase: "nombre", href: `#/apps/${app.id}`, "data-k": `fila-${app.id}` }, app.nombre, estado(app.estado)),
      carril(app.nombre, bloques, desde, hasta, fallas), controles(app, { breve: true }))),
    h("div", { clase: "pie-franja" }, leyenda(),
      comoTabla("franja", ["App", "Estado", "Tiempo encendida", "Veces que se encendió"],
        filas.map(({ app, bloques }) => [app.nombre, ESTADOS[app.estado], bloques.length ? duracion(encendida(bloques)) : "Sin datos", bloques.length ? String(bloques.filter((b) => b.encendida).length) : "Sin datos"]), "Actividad de las últimas 24 horas")));
}

const enCircuito = ({ agente }) => new Set(agente.abiertos.filter((i) => i.gravedad < 3).map((i) => i.clave));

function delAgente({ agente }) {
  const lista = agente.abiertos.filter((i) => i.gravedad < 3 && i.estado !== "ayuda");
  if (!lista.length) return null;
  const grave = lista.some((i) => i.gravedad === 1 && i.estado !== "comprobando");
  const { encargo } = agente;
  return h("div", { clase: `alerta ${grave ? "grave" : ""}`, role: "status" }, glifo(grave ? "caida" : encargo ? "despertando" : "aviso"),
    h("div", null, h("strong", null, lista.length === 1 ? lista[0].titulo : `${lista.length} problemas`),
      h("ul", { clase: "en-curso" }, lista.slice(0, 5).map((i) => h("li", null, lista.length > 1 && h("span", null, i.titulo), marca(...situacion(i, agente)))), lista.length > 5 && h("li", null, `y ${lista.length - 5} más`)),
      encargo?.estado === "trabajando" && encargo.ultimo && h("p", null, encargo.ultimo.texto),
      !agente.atento && h("p", null, "El agente no está conectado: abre Claude en el computador.")),
    h("div", { clase: "acciones" }, h("a", { clase: "boton", href: "#/problemas", "data-k": "ver-problemas" }, "Ver")));
}
const resueltos = ({ agente }) => agente.resueltos.slice(0, 3).map((i) => h("div", { clase: "alerta resuelta" }, glifo("bien", "en-linea"),
  h("div", null, h("strong", null, `Resuelto: ${i.titulo}`), i.resultado && h("p", null, i.resultado))));

function alertas(resumen) {
  const { atencion, conexiones, agente } = resumen;
  const tomados = enCircuito(resumen);
  const graves = [...agente.abiertos.filter((i) => i.estado === "ayuda").map((i) => ({ id: i.clave, titulo: i.titulo, detalle: i.resultado ?? i.detalle, destino: "#/problemas" })),
    ...atencion.filter((a) => a.gravedad === 1 && !tomados.has(a.id))];
  const volviendo = conexiones.filter((c) => c.estado === "reconectando");
  if (!graves.length && !volviendo.length && !tomados.size && !agente.resueltos.length) return null;
  const probar = (id) => ["azure", "github", "cloudflare", "hostinger", "sitios", "dominios", "proveedores"].includes(id)
    && accion("Probar ahora", `/plataformas/${id}/comprobar`, { clave: `probar-${id}`, listo: "Probando la conexión." });
  return h("section", { clase: "alertas", "aria-label": "Fallas graves" },
    graves.map((a) => h("div", { clase: "alerta grave" }, glifo("caida"),
      h("div", null, h("strong", null, a.titulo), h("p", null, a.detalle)),
      h("div", { clase: "acciones" }, a.id.startsWith("conexion-") && probar(a.id.slice(9)), h("a", { clase: "boton", href: a.destino, "data-k": `g-${a.id}` }, "Ver detalle")))),
    volviendo.map((c) => h("div", { clase: "alerta", role: "status" }, glifo("despertando"),
      h("div", null, h("strong", null, c.titulo), h("p", null, `${c.detalle} Va en el intento ${c.fallos} y sigue solo: no tienes que hacer nada.`)))),
    delAgente(resumen), resueltos(resumen));
}

function pendientes(resumen) {
  const tomados = enCircuito(resumen);
  const lista = resumen.atencion.filter((p) => p.gravedad > 1 && !tomados.has(p.id));
  if (!lista.length) return h("p", { clase: "nada" }, glifo("bien", "en-linea"), "Nada pendiente.");
  const tonos = { 2: ["aviso", "Por revisar"], 3: ["nota", "Cuando puedas"] };
  return h("ol", { clase: "pendientes" }, lista.map((p) => h("li", { clase: `g${p.gravedad}` },
    glifo(tonos[p.gravedad][0], p.gravedad === 3 ? "sin-datos" : tonos[p.gravedad][0]),
    h("a", { href: p.destino, "data-k": `p-${p.id}` }, p.titulo), h("span", null, p.detalle), h("em", null, tonos[p.gravedad][1]))));
}

function lecturas({ revision, pruebas, dominio, sitios, fuentes }) {
  const deGitHub = fuentes.find((f) => f.id === "github");
  const conResultado = pruebas?.filter((p) => p.conclusion) ?? [];
  const otros = sitios?.slice(1) ?? null;
  const lectura = (href, titulo, valor, detalle) => h("a", { href, "data-k": `l-${titulo}` }, h("span", null, titulo), h("strong", null, valor), h("small", null, detalle));
  return h("div", { clase: "lecturas" },
    lectura("#/portafolio", "Páginas del portafolio", revision ? `${revision.paginas - revision.conError} de ${revision.paginas}` : "Revisando",
      revision ? (revision.rotos ? plural(revision.rotos, "enlace roto", "enlaces rotos") : "sin enlaces rotos") : "tarda cerca de un minuto"),
    lectura("#/portafolio", "Pruebas en main", conResultado.length ? `${conResultado.filter((p) => p.conclusion === "success").length} de ${conResultado.length}` : "Sin datos",
      conResultado.length ? "flujos aprobados" : deGitHub.conexion === "pausa" ? "GitHub limitó las consultas" : deGitHub.estado === "error" ? "sin conexión con GitHub" : "leyendo GitHub"),
    lectura("#/portafolio", "Certificado", dominio?.certificado ? plural(diasHasta(dominio.certificado.vence), "día", "días") : "Sin datos",
      dominio?.vence ? `el dominio vence en ${plural(diasHasta(dominio.vence), "día", "días")}` : "vencimiento del dominio sin datos"),
    lectura("#/plataformas", "Otros sitios", !otros ? "Leyendo" : otros.length ? `${otros.filter((s) => s.bien).length} de ${otros.length}` : "Ninguno",
      !otros ? "su dirección pública" : otros.length ? "responden" : "sin otros sitios"));
}

export const hoy = {
  temas: ["problemas", "trafico", "suscripciones", "empleo", "apps", "azure", "estados", "github", "sitios", "dominios", "actividad", "revision", "cloudflare", "hostinger", "proveedores", "enlaces"],
  cargar: async (_, uso) => {
    const [resumen, actividad] = await Promise.all([leer("/resumen", { uso }), leer("/actividad?horas=24")]);
    return { resumen, actividad };
  },
  cadaMinuto: true,
  dibujar({ resumen, actividad }) {
    const azure = resumen.fuentes.find((f) => f.id === "azure");
    const sinHistorial = actividad.apps.every((a) => !a.tramos.length);
    return h("div", null,
      h("header", { clase: "ronda" },
        h("div", null, h("h1", null, ronda(resumen)),
          h("p", null, `${recuento(resumen.apps)}. `, estadoLeido(azure)),
          h("p", { clase: "agente-hoy" }, "Agente de Claude: ", enPalabras(resumen.agente)))),
      alertas(resumen),
      seccion("Tus apps", h("span", { clase: "solo-ancha" }, "Las últimas 24 horas. Sereno solo mira: ninguna se enciende si no lo pides."),
        azure.estado !== "conectado" && !resumen.conexiones.some((c) => ["azure", "internet"].includes(c.id)) && frescura(azure),
        sinHistorial && vacio(actividad.fuente.estado === "leyendo" ? "Leyendo el historial de Azure" : "Aún no hay historial",
          actividad.fuente.error ?? actividad.fuente.motivo ?? "La primera lectura trae 14 días y tarda unos segundos."),
        franja(resumen.apps, actividad, azure)),
      seccion("Por revisar", null, pendientes(resumen)),
      lecturas(resumen));
  },
};
