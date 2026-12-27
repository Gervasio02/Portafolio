import { enviar } from "../api.js";
import { h } from "../dom.js";
import { cuando, fechaHora } from "../formato.js";
import { accion, aviso, glifo, marca, vacio } from "../piezas.js";
import { completar, sugerencias } from "../sugerencias.js";

let sobre = null;
const cuadro = h("textarea", { id: "e-mensaje", "data-k": "e-mensaje", rows: 3, maxlength: 4000 });
const escrito = h("span");
const propuesto = h("span", { clase: "propuesto" });
const usar = h("button", { type: "button", clase: "usar", "data-k": "e-usar", title: "Usar la sugerencia (o flecha derecha)", hidden: true }, ">");
let posibles = [];
function sugerir() {
  const resto = completar(cuadro.value, posibles);
  escrito.textContent = cuadro.value;
  propuesto.textContent = cuadro.value.length + resto.length > cuadro.maxLength ? "" : resto;
  usar.hidden = !propuesto.textContent;
  usar.setAttribute("aria-label", `Usar la sugerencia: ${cuadro.value}${resto}`);
}
function usarla() {
  cuadro.value += propuesto.textContent;
  sugerir();
  cuadro.focus();
  cuadro.setSelectionRange(cuadro.value.length, cuadro.value.length);
}
cuadro.addEventListener("input", sugerir);
cuadro.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowRight" || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.isComposing || usar.hidden || cuadro.selectionStart !== cuadro.value.length) return;
  e.preventDefault();
  usarla();
});
usar.addEventListener("pointerdown", (e) => e.preventDefault());
usar.addEventListener("click", usarla);

export const escribirSobre = (p) => (sobre = p.id);
export function olvidarChat() {
  sobre = null;
  todos = false;
  cuadro.value = "";
  posibles = [];
  sugerir();
}

function atencion(c) {
  const espera = "Tu mensaje queda en cola y se responde cuando vuelva.";
  if (c.estado === "limite" && c.hasta > Date.now()) return ["aviso", `Se alcanzó el límite de tu plan de Claude. Sigue desde el ${fechaHora(c.hasta)}, si el PC está encendido.`];
  if (!c.atento) return ["aviso", c.visto ? ["El agente no está atento desde ", cuando(c.visto), `: el PC está apagado o el chat está cerrado. ${espera}`] : `El agente todavía no se conecta desde tu PC. ${espera}`];
  if (c.estado === "tope") return ["aviso", "Llegó al máximo de respuestas de hoy, para no gastar tu plan. Sigue mañana."];
  if (c.estado === "sin-configurar") return ["aviso", "El agente todavía no recoge estos mensajes: falta activar el chat en su configuración."];
  if (c.estado === "falla") return ["aviso", "No pudo responder. Lo intenta de nuevo en un minuto."];
  if (c.estado === "respondiendo") return ["despertando", "Está respondiendo. Suele tardar menos de un minuto; revisar correos toma más."];
  return ["en-linea", "Atento en tu PC. Usa tu plan de Claude, sin cobro aparte."];
}

function espera(m, c) {
  if (m.de !== "tu" || m.estado === "respondido") return null;
  if (!c.atento) return m.estado === "recibido" ? "El agente lo recibió" : "En cola";
  return c.estado === "respondiendo" ? "Respondiendo…" : m.estado === "recibido" ? "El agente lo recibió" : ["limite", "tope", "falla", "sin-configurar"].includes(c.estado) ? "En cola" : "Llegando al agente…";
}
const nombre = (d, id) => d.propuestas.find((p) => p.id === id)?.aviso.titulo || `propuesta ${id}`;

function burbuja(m, d) {
  return h("li", { clase: `mensaje de-${m.de}` },
    h("p", { clase: "quien" }, m.de === "tu" ? "Tú" : "Agente", ", ", cuando(m.momento), m.propuesta ? `, sobre ${nombre(d, m.propuesta)}` : ""),
    h("div", { clase: "dicho" }, m.texto),
    espera(m, d.chat) && h("p", { clase: "quien" }, espera(m, d.chat)));
}

async function copiar(d) {
  try {
    await navigator.clipboard.writeText(d.chat.mensajes.slice(-30).map((m) => `${m.de === "tu" ? "Yo" : "Agente de empleo"}: ${m.texto}`).join("\n\n"));
    aviso("Conversación copiada. Incluye datos tuyos: pégala solo donde confíes.");
  } catch {
    aviso("El navegador no dejó copiar.", true);
  }
}

const A_LA_VISTA = 20;
let todos = false;
let partes = null;
export const chatAlDia = (d, recargar) => cuadro.isConnected && (llenar(d, recargar), true);
function llenar(d, recargar) {
  const [tono, texto] = atencion(d.chat);
  const { mensajes } = d.chat;
  partes.estado.replaceChildren(glifo(tono), h("span", null, texto));
  const antes = todos ? 0 : Math.max(0, mensajes.length - A_LA_VISTA);
  partes.conversacion.replaceChildren(...(antes ? [h("p", null, h("button", { type: "button", clase: "enlace-boton", onclick: () => (todos = true, recargar()) }, `Ver ${antes} anteriores`))] : []), mensajes.length
    ? h("ol", { clase: "conversacion" }, mensajes.slice(antes).map((m) => burbuja(m, d)))
    : vacio("Conversa con el agente", "Pídele cambiar una carta, el CV de un aviso o tus criterios, o entrégale un dato que falte. Lo que cambie lo apruebas tú en Propuestas."));
  partes.sobre.replaceChildren(...(sobre ? [h("span", null, `Sobre: ${nombre(d, sobre)}`), h("button", { type: "button", clase: "enlace-boton", onclick: () => (sobre = null, recargar()) }, "Quitar")] : []));
  partes.sobre.hidden = !sobre;
  partes.copiar.hidden = !mensajes.length;
  posibles = sugerencias(d, sobre);
  sugerir();
  partes.copiar.firstChild.onclick = () => copiar(d);
}

export function chat(d, recargar) {
  const error = h("p", { clase: "error", role: "alert" });
  const boton = h("button", { type: "submit", clase: "boton principal", "data-k": "e-enviar" }, "Enviar");
  const form = h("form", { clase: "escribir", onsubmit: async (e) => {
    e.preventDefault();
    if (!cuadro.value.trim()) return cuadro.focus();
    boton.disabled = true;
    error.textContent = "";
    try {
      await enviar("/empleo/mensaje", { texto: cuadro.value, propuesta: sobre });
      cuadro.value = "";
      sugerir();
      sobre = null;
      boton.disabled = false;
      recargar();
    } catch (falla) {
      error.textContent = falla.estado ? falla.message : "Se cortó la conexión. Mira si tu mensaje aparece antes de repetirlo.";
      boton.disabled = false;
    }
  } },
  h("p", { clase: "sobre" }), h("label", { for: "e-mensaje" }, "Escríbele al agente"), h("div", { clase: "cuadro" }, h("div", { clase: "detras", "aria-hidden": "true" }, escrito, propuesto), cuadro, usar), error, h("div", { clase: "acciones" }, boton));
  partes = { estado: h("p", { clase: "frescura", role: "status" }), conversacion: h("div"), sobre: form.firstChild, copiar: h("p", null, h("button", { type: "button", clase: "enlace-boton" }, "Copiar conversación")) };
  llenar(d, recargar);
  return h("section", { clase: "seccion chat", "aria-label": "Chat con el agente" }, partes.estado, partes.conversacion, form, partes.copiar);
}

const QUE = {
  postulacion_enviada: ["en-linea", "Postulación enviada"], correo_enviado: ["en-linea", "Correo enviado"], correo_recibido: ["nota", "Correo recibido"],
  entrevista_propuesta: ["aviso", "Entrevista por confirmar"], entrevista_confirmada: ["en-linea", "Entrevista confirmada"], entrevista_cancelada: ["sin-datos", "Entrevista cancelada"],
};
const situacion = (p) => (p.enviada || p.estado === "postulado" ? "enviada" : p.decision ? (p.decision.cual === "aprobar" ? "aprobada, por enviar" : "rechazada") : p.bloqueo ? "detenida" : p.estado === "aprobado" ? "aprobada, por enviar" : "por decidir");

export function movimientos(d) {
  const esperando = d.chat.mensajes.some((m) => m.estado && m.estado !== "respondido" && m.texto === "Revisa los correos de mis postulaciones.");
  return h("section", { clase: "seccion" },
    h("p", { clase: "frescura" }, h("span", null, "Lo que el agente registró desde el correo y los portales. Son resúmenes suyos.")),
    h("div", { clase: "acciones" }, accion(esperando ? "Revisión pedida" : "Revisar correos ahora", "/empleo/correos", { desactivado: esperando, listo: "El agente los revisará y te contará en el chat. Usa tu plan." })),
    d.actividad.length ? h("ul", { clase: "postulaciones movimientos" }, d.actividad.map((a) => {
      const p = d.propuestas.find((x) => x.id === a.propuesta);
      return h("li", { clase: "postulacion" },
        marca(...[QUE[a.tipo][0], QUE[a.tipo][0], QUE[a.tipo][1]]),
        h("h3", null, a.titulo || "Sin asunto"),
        h("p", null, [a.empresa, a.contacto].filter(Boolean).join(", ") || "Sin remitente"),
        a.detalle && h("p", null, a.detalle),
        h("p", { clase: "tenue" }, a.cuando ? fechaHora(a.cuando) : "Sin fecha", p && `. Postulación ${situacion(p)}: ${p.aviso.titulo}`));
    })) : vacio("Todavía no hay movimientos", "Aparecen aquí cuando el agente envía algo o registra un correo de tus postulaciones."));
}
