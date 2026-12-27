import { enviar, leer } from "../api.js";
import { h } from "../dom.js";
import { cuando, DIA, fechaHora, plural } from "../formato.js";
import { accion, aviso, datos, encabezado, glifo, marca, preguntar, vacio } from "../piezas.js";
import { chat, chatAlDia, escribirSobre, movimientos, olvidarChat } from "./empleo-chat.js";

const CORTE = "Se cortó la conexión con Sereno. Mira la lista antes de repetir.";
const siFalla = (falla) => (falla.estado ? falla.message : CORTE);

const marcadas = new Set();
let parte = "propuestas";
export function olvidarMarcadas() {
  marcadas.clear();
  parte = "propuestas";
  olvidarChat();
}
const llave = (p) => `${p.id}:${p.sello}`;

const lugar = (p) => [p.aviso.lugar, p.aviso.modalidad, p.aviso.nivel].filter(Boolean).join(", ");
const porDonde = (p) => (p.envio.canal === "correo" ? `Por correo a ${p.envio.destino}` : `En el formulario de ${p.aviso.fuente || "su portal"}`);
const elegida = ({ id, sello }) => ({ id, sello });


const texto = (titulo, valor, falta) => h("div", { clase: "saldra" }, h("h4", null, titulo), valor.trim() ? h("div", { clase: "carta" }, valor) : h("p", { clase: "tenue" }, falta));

const esRespuesta = (p) => p.tipo === "respuesta";
const envio = (p) => [
  datos(
    ["Se envía", p.envio.canal === "correo" ? "Por correo" : `En el formulario de ${p.aviso.fuente || "su portal"}`],
    p.envio.canal === "correo" && ["Destinatario", p.envio.destino],
    (p.envio.canal === "correo" || p.envio.asunto) && ["Asunto", p.envio.asunto],
    p.envio.canal === "portal" && p.envio.destino && ["Destinatario", p.envio.destino],
    (!esRespuesta(p) || p.envio.cv) && ["CV adjunto", p.envio.cv || "Sin CV"]),
  p.envio.cv_ajuste && texto("Cambios en el CV para este aviso", p.envio.cv_ajuste, ""),
  texto(esRespuesta(p) ? "Respuesta" : "Carta", p.envio.carta, "Sin texto."), (!esRespuesta(p) || p.envio.respuestas) && texto("Respuestas al formulario", p.envio.respuestas, "Sin respuestas."),
];

const delAviso = (p) => (esRespuesta(p) ? h("p", null, `Contesta un correo${p.aviso.empresa ? ` de ${p.aviso.empresa}` : ""}.`) : [
  datos(["Empresa", p.aviso.empresa || "Sin dato"], ["Lugar", lugar(p) || "Sin dato"], ["Sueldo", p.aviso.sueldo || "No lo dice"], ["Publicado", p.aviso.publicado || "Sin dato"]),
  h("p", null, `Fuente: ${p.aviso.fuente || "sin nombre"}. `, p.aviso.url ? h("a", { clase: "enlace", href: p.aviso.url }, "Ver el aviso original") : p.aviso.sitio ? `El enlace va a ${p.aviso.sitio}, un sitio que Sereno no conoce.` : "El aviso no trae enlace."),
]);

const evaluacion = ({ evaluacion: e, ...p }) => esRespuesta(p) ? e.motivo && h("div", { clase: "evaluacion" }, h("h4", null, "El correo que recibiste"), h("p", null, e.motivo)) : h("div", { clase: "evaluacion" },
  h("h4", null, "Evaluación del agente"),
  h("p", null, e.nota === null ? "Sin nota. " : h("strong", null, `${e.nota} de 100. `), e.motivo || "Sin motivo escrito."),
  e.faltas.length > 0 && [h("p", null, "Lo que te faltaría:"), h("ul", null, e.faltas.map((f) => h("li", null, f)))]);

function revisar(lista, recargar, fuera = 0) {
  const varias = lista.length > 1;
  const error = h("p", { clase: "error", role: "alert" });
  const ocupar = (si) => [aprobar, rechazar].forEach((b) => b && (b.disabled = si));
  const decidir = async (ruta, listo) => {
    ocupar(true);
    error.textContent = "";
    try {
      await enviar(ruta, { elegidas: lista.map(elegida) });
      lista.forEach((p) => marcadas.delete(llave(p)));
      dialogo.close();
      aviso(listo);
      recargar();
    } catch (falla) {
      if ([403, 422, 423, 428, 429].includes(falla.estado)) {
        error.textContent = falla.message;
        return ocupar(false);
      }
      dialogo.close();
      aviso(siFalla(falla), true);
      recargar();
    }
  };
  const puede = lista.every((p) => !p.sinAprobar && p.decision?.cual !== "aprobar" && !(p.decision?.cual === "rechazar" && p.decision.entregada));
  const aprobar = puede && h("button", { type: "button", clase: "boton principal", onclick: () => decidir("/empleo/aprobar", varias ? `${lista.length} aprobadas. El agente las enviará.` : "Aprobada. El agente la enviará.") },
    varias ? `Aprobar estas ${lista.length}` : lista[0].bloqueo && lista[0].estado === "aprobado" ? "Aprobar y reintentar" : "Aprobar");
  const rechazar = !varias && !lista[0].sinRechazar && lista[0].decision?.cual !== "rechazar" && h("button", { type: "button", clase: "boton", onclick: () => decidir("/empleo/rechazar", "Rechazada.") }, "Rechazar");
  const dialogo = h("dialog", { clase: "dialogo revision", "aria-labelledby": "dialogo-titulo" },
    h("h2", { id: "dialogo-titulo", tabindex: "-1" }, varias ? `Revisa las ${lista.length} postulaciones` : lista[0].aviso.titulo || "Sin título"),
    puede && h("p", null, "Esto es todo lo que se enviará a tu nombre. El agente lo envía después de que apruebes."),
    fuera > 0 && h("p", { clase: "frescura" }, glifo("aviso"), h("span", null, `${plural(fuera, "marcada quedó fuera", "marcadas quedaron fuera")}: las que se aprueban por separado van una por una, abriéndolas, y las que ya no se pueden enviar no se aprueban.`)),
    lista.map((p) => h("article", { clase: "propuesta" },
      varias && h("h3", null, p.aviso.titulo || "Sin título"),
      p.bloqueo && h("p", { clase: "detenida" }, glifo("aviso"), h("span", null, /^falta/i.test(p.bloqueo) ? p.bloqueo : `El agente no pudo enviarla: ${p.bloqueo}`)),
      p.sinAprobar && p.estado !== "aprobado" && h("p", { clase: "frescura" }, glifo("aviso"), h("span", null, p.sinAprobar)),
      delAviso(p), h("section", { clase: "envio", "aria-label": "Lo que se enviará" }, h("h3", null, "Lo que se enviará"), envio(p)), evaluacion(p))),
    error,
    h("div", { clase: "acciones" }, h("button", { type: "button", clase: "boton", onclick: () => dialogo.close() }, puede || rechazar ? "Cancelar" : "Cerrar"),
      !varias && !lista[0].sinRechazar && h("button", { type: "button", clase: "boton", onclick: () => (dialogo.close(), escribirSobre(lista[0]), parte = "chat", recargar()) }, "Pedir un cambio"), rechazar, aprobar));
  dialogo.addEventListener("close", () => dialogo.remove());
  document.body.append(dialogo);
  dialogo.showModal();
  dialogo.scrollTop = 0;
  dialogo.querySelector("h2").focus({ preventScroll: true });
}

async function rechazarVarias(lista, recargar) {
  const n = lista.length;
  if (!(await preguntar({ titulo: `¿Rechazar ${plural(n, "postulación", "postulaciones")}?`, detalle: `${lista.slice(0, 8).map((p) => p.aviso.titulo || "Sin título").join("; ")}${n > 8 ? `, y ${n - 8} más` : ""}. No se enviarán.`, boton: "Rechazar" }))) return;
  try {
    await enviar("/empleo/rechazar", { elegidas: lista.map(elegida) });
    lista.forEach((p) => marcadas.delete(llave(p)));
    aviso(n === 1 ? "Rechazada." : `${n} rechazadas.`);
  } catch (falla) {
    aviso(siFalla(falla), true);
  }
  recargar();
}


function situacion(p) {
  if (p.decision?.cual === "rechazar" && p.enviando) return marca("aviso", "aviso", "Rechazada, pero el agente ya la estaba enviando");
  if (p.decision) {
    const donde = p.decision.entregada ? "El agente ya la recibió" : "Falta que el agente la recoja";
    return p.decision.cual === "aprobar" ? marca("bien", "en-linea", `Aprobada. ${donde}.`) : marca("nota", "sin-datos", `Rechazada. ${donde}.`);
  }
  if (p.enviada || p.estado === "postulado") return marca("bien", "en-linea", p.enviada ? `Enviada el ${fechaHora(p.enviada)}` : "Enviada");
  if (p.enviando) return marca("despertando", "despertando", "El agente la está enviando");
  if (p.bloqueo) return marca("aviso", "aviso", `No salió: ${p.bloqueo}`);
  if (p.estado === "aprobado") return marca("bien", "en-linea", "Aprobada, por enviar");
  if (!p.vigente) return marca("aviso", "aviso", "El aviso ya no está publicado");
  return p.individual ? marca("nota", "sin-datos", "Se aprueba por separado") : null;
}

function fila(p, recargar, { marcable = false, alMarcar } = {}) {
  const id = `e-${p.id}`;
  const casilla = marcable && h("input", { type: "checkbox", id, "data-k": `e-${llave(p)}`, checked: marcadas.has(llave(p)), onchange: (e) => {
    if (e.target.checked) marcadas.add(llave(p));
    else marcadas.delete(llave(p));
    alMarcar();
  } });
  const nombre = p.aviso.titulo || "Sin título";
  return h("li", { clase: "postulacion" },
    h("div", { clase: "elegir" }, casilla, h("h3", null, marcable ? h("label", { for: id }, nombre) : nombre)),
    h("p", null, [p.aviso.empresa, lugar(p)].filter(Boolean).join(". ") || "Sin más datos del aviso"),
    !esRespuesta(p) && h("p", null, p.aviso.sueldo || "No dice el sueldo"),
    h("p", { clase: "tenue" }, esRespuesta(p) ? "Respuesta a un correo." : `${p.aviso.fuente || "Fuente sin nombre"}. ${porDonde(p)}.`),
    p.evaluacion.nota !== null && h("p", { clase: "tenue" }, `Evaluación del agente: ${p.evaluacion.nota} de 100`),
    situacion(p),
    h("div", { clase: "acciones" },
      h("button", { type: "button", clase: "boton", "data-k": `ver-${p.id}`, "aria-label": `Ver y decidir ${nombre}`, onclick: () => revisar([p], recargar) }, p.sinRechazar ? "Ver lo enviado" : "Ver completa"),
      p.decision?.retirable && accion("Volver a decidir", "/empleo/retirar", { clave: `retirar-${p.id}`, cuerpo: elegida(p), descripcion: `Volver a decidir ${nombre}`, siFalla, listo: "Quedó por decidir." })));
}

export const empleo = {
  temas: ["empleo"],
  cadaMinuto: true,
  cargar: (_, uso) => leer("/empleo", { uso }),
  alDia: (d, { recargar }) => parte === "chat" && chatAlDia(d, recargar),
  dibujar(d, { recargar }) {
    const cabeza = encabezado("Empleo", "El agente propone y tú decides. Nada se envía sin tu aprobación. En esta muestra buscas trabajo como una diseñadora gráfica inventada.");
    const pestana = (id, nombre) => h("button", { type: "button", "data-k": `parte-${id}`, "aria-pressed": String(parte === id), onclick: () => (parte = id, recargar()) }, nombre);
    const titulo = h("div", null, cabeza, h("div", { clase: "filtros", role: "group", "aria-label": "Qué ver" }, pestana("propuestas", "Propuestas"), pestana("chat", "Chat"), pestana("movimientos", "Movimientos")));
    if (parte === "chat") return h("div", null, titulo, chat(d, recargar));
    if (parte === "movimientos") return h("div", null, titulo, movimientos(d));
    if (!d.llego) return h("div", null, titulo, vacio("Todavía no hay propuestas", "Aparecen aquí cuando el agente de empleo envía su lista."));
    const vieja = Date.now() - d.generado > DIA;
    const frescura = h("p", { clase: "frescura" }, vieja && glifo("aviso"), h("span", null, "Lista del agente de ", cuando(d.generado), vieja ? ". No está al día: algún aviso pudo cerrar." : "."));
    if (!d.conocido) {
      marcadas.clear();
      return h("div", null, titulo, frescura, vacio("No se puede decidir con esta lista", "El agente usa un formato que Sereno todavía no conoce. Hay que actualizar Sereno."));
    }
    const libre = (p) => !p.decision && !p.sinRechazar;
    const detenidas = d.propuestas.filter((p) => libre(p) && p.bloqueo);
    const porDecidir = d.propuestas.filter((p) => libre(p) && !p.bloqueo && p.estado === "preparado");
    const decididas = d.propuestas.filter((p) => p.decision);
    const aprobadas = d.propuestas.filter((p) => !p.decision && p.estado === "aprobado" && !p.bloqueo && !p.enviada);
    const enviando = d.propuestas.filter((p) => !p.decision && p.enviando && !aprobadas.includes(p));
    const enviadas = d.propuestas.filter((p) => p.estado === "postulado" || p.enviada);
    const vigentes = new Set(porDecidir.map(llave));
    for (const m of marcadas) if (!vigentes.has(m)) marcadas.delete(m);

    const elegidas = () => porDecidir.filter((p) => marcadas.has(llave(p)));
    const aprobables = (lista) => lista.filter((p) => !p.sinAprobar && (lista.length === 1 || !p.individual));
    const cuantas = h("p", { role: "status" });
    const rechazar = h("button", { type: "button", clase: "boton", "data-k": "rechazar-marcadas", onclick: () => rechazarVarias(elegidas(), recargar) }, "Rechazar");
    const aprobar = h("button", { type: "button", clase: "boton principal", "data-k": "aprobar-marcadas", onclick: () => {
      const lista = elegidas();
      const van = aprobables(lista);
      revisar(van, recargar, lista.length - van.length);
    } }, "Revisar y aprobar");
    const barra = h("div", { clase: "marcadas" }, cuantas, h("div", { clase: "acciones" }, rechazar, aprobar));
    const todas = h("input", { type: "checkbox", id: "e-todas", onchange: () => {
      for (const p of porDecidir) {
        if (todas.checked) marcadas.add(llave(p));
        else marcadas.delete(llave(p));
      }
      for (const c of lista.querySelectorAll("input[type=checkbox]")) c.checked = todas.checked;
      contar();
    } });
    const contar = () => {
      const n = elegidas().length;
      const van = aprobables(elegidas()).length;
      barra.hidden = n === 0;
      cuantas.textContent = n > d.tope ? `${n} marcadas. Se deciden hasta ${d.tope} a la vez.` : `${plural(n, "marcada", "marcadas")}.${n > van ? ` ${n - van} no se ${n - van === 1 ? "aprueba" : "aprueban"} en grupo.` : ""}`;
      rechazar.disabled = n > d.tope;
      aprobar.disabled = !van || n > d.tope;
      todas.checked = n > 0 && n === porDecidir.length;
      todas.indeterminate = n > 0 && n < porDecidir.length;
    };
    const lista = h("ul", { clase: "postulaciones" }, porDecidir.map((p) => fila(p, recargar, { marcable: true, alMarcar: contar })));
    contar();
    const grupo = (nombre, suyas) => suyas.length > 0 && h("section", { clase: "seccion" }, h("div", { clase: "titulo" }, h("h2", null, nombre)), h("ul", { clase: "postulaciones" }, suyas.map((p) => fila(p, recargar))));
    return h("div", null, titulo, frescura,
      d.ilegibles > 0 && h("p", { clase: "frescura" }, glifo("aviso"), h("span", null, `${plural(d.ilegibles, "propuesta llegó", "propuestas llegaron")} con datos que no se entienden y no se ${d.ilegibles === 1 ? "muestra" : "muestran"}.`)),
      grupo("Falta algo que resuelvas tú", detenidas),
      h("section", { clase: "seccion" }, h("div", { clase: "titulo" }, h("h2", null, "Por decidir")),
        porDecidir.length ? [h("p", { clase: "elegir todas" }, todas, h("label", { for: "e-todas" }, `Marcar todas (${porDecidir.length})`)), lista, barra] : h("p", { clase: "nada" }, glifo("bien", "en-linea"), "Nada por decidir.")),
      grupo("Ya decididas", decididas), grupo("Aprobadas, en manos del agente", [...enviando, ...aprobadas]),
      enviadas.length > 0 && h("details", { "data-k": "enviadas" }, h("summary", null, `Enviadas (${enviadas.length})`), h("ul", { clase: "postulaciones" }, enviadas.map((p) => fila(p, recargar)))));
  },
};
