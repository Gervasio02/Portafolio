import { ACTIVIDAD, MENSAJES, PROPUESTAS } from "./empleos.js";
import { sumar } from "./plazos.js";

export const MIN = 60_000;
export const HORA = 60 * MIN;
export const DIA = 24 * HORA;
export const iso = (t) => new Date(Math.floor(t / 1000) * 1000).toISOString().replace(".000Z", "Z");

export const PRACTICA = { id: "quillay", nombre: "Vivero Quillay", tipo: "Tienda de plantas inventada" };

export function azar(texto) {
  let n = 2166136261;
  for (const letra of texto) n = Math.imul(n ^ letra.charCodeAt(0), 16777619);
  n ^= n >>> 15;
  n = Math.imul(n, 2246822507);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
}


const EQUIPOS = [
  ["CAJA-MSTR-4A7K", "suscripcion", "mes", 4.2, "Almacén La Esquina Azul", "almacen@esquinaazul.example", "Paga los primeros días del mes", false, 0.1],
  ["CAJA-MSTR-9PVD", "prueba", "prueba", 1.6, "", "", "", false, 0.03],
  ["CAJA-MSTR-3HXE", "prueba", "prueba", -2.3, "Verdulería El Tomate Feliz", "hola@tomatefeliz.example", "Pidió que la llamen el lunes", false, 2.1],
  ["CAJA-MSTR-7QWN", "suscripcion", "ano", 208, "Ferretería Clavo y Canela", "ventas@clavoycanela.example", "", false, 0.4],
  ["CAJA-MSTR-2GTY", "suscripcion", "indefinida", null, "Bazar Mil Cositas", "", "Primer cliente, sin vencimiento", false, 5.5],
  ["CAJA-MSTR-6JRC", "suscripcion", "mes", 17, "Carrito El Buen Pan", "carrito@buenpan.example", "", true, 11],
];
export function suscripciones(ahora) {
  const equipos = EQUIPOS.map(([codigo, tipo, plan, dias, cliente, contacto, nota, suspendida, visto], i) => ({
    id: i + 1, app: "caja", nombre: "Caja", codigo, tipo, plan, cliente, contacto, nota, suspendida, vence: dias === null ? null : iso(ahora + dias * DIA),
    inicio: iso(ahora - 25 * DIA), visto: iso(ahora - visto * DIA), creado: iso(ahora - (32 + i * 6) * DIA), version: "1.1.0", terminos: "", revision: 1, codigoManual: null,
  }));
  const movimientos = equipos.flatMap((e) => [
    e.tipo === "suscripcion" && { equipo: e.id, accion: "activar", detalle: e.vence ? `${e.plan === "ano" ? "12 meses" : "1 mes"}, hasta ${e.vence}` : "Sin vencimiento", creado: e.inicio },
    { equipo: e.id, accion: "prueba", detalle: "Prueba de 7 días", creado: e.creado },
  ].filter(Boolean));
  return { equipos, movimientos, momento: ahora - 6 * MIN };
}


export function propuesta(p, id, ahora) {
  const enviada = p.enviadaDias ? ahora - p.enviadaDias * DIA : null;
  return {
    id, sello: `muestra-${id}-1`, estado: enviada ? "postulado" : "preparado", tipo: p.tipo ?? "postulacion", corta: p.corta ?? null,
    aviso: { titulo: p.titulo, empresa: p.empresa, lugar: p.lugar, modalidad: p.modalidad, nivel: p.nivel, sueldo: p.sueldo, publicado: iso(ahora - p.dias * DIA).slice(0, 10), fuente: p.fuente, url: p.url, sitio: "" },
    evaluacion: { nota: p.nota ?? null, motivo: p.motivo, faltas: p.faltas ?? [] },
    envio: { canal: p.canal, destino: p.destino, asunto: p.asunto, carta: p.carta, respuestas: p.respuestas ?? "", cv: p.cv, cv_ajuste: p.cv_ajuste ?? "" },
    bloqueo: p.bloqueo ?? "", vigente: true, individual: Boolean(p.individual), enviada, enviando: false, decision: null,
  };
}
export function empleo(ahora) {
  const propuestas = PROPUESTAS.map((p, i) => propuesta(p, i + 1, ahora));
  return {
    propuestas, generado: ahora - 3 * HORA, estado: "listo", nueva: false, corregidas: 0,
    mensajes: MENSAJES.map((m, i) => ({ id: i + 1, de: m.de, propuesta: null, texto: m.texto, momento: ahora - m.minutos * MIN, estado: m.de === "tu" ? "respondido" : null })),
    actividad: ACTIVIDAD.map((a) => ({ tipo: a.tipo, cuando: ahora - a.horas * HORA, propuesta: a.de + 1, empresa: PROPUESTAS[a.de].empresa, titulo: a.titulo, contacto: a.contacto, detalle: a.detalle })),
  };
}


const enChile = (t) => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
export const cuentas = (ahora) => [
  { id: "claude", nombre: "Claude", herramienta: "claude", propia: false, plan: "mensual", planEscrito: true, precio: 18, moneda: "USD", renovacion: "mensual", proximo: enChile(ahora + 9 * DIA),
    limites: [{ nombre: "Límite de 5 horas", minutos: 300, usado: 38, renueva: ahora + 2.6 * HORA }, { nombre: "Límite semanal", minutos: 10_080, usado: 46, renueva: ahora + 3.2 * DIA }], leido: ahora - 12 * MIN, origen: "programa" },
  { id: "codex", nombre: "ChatGPT y Codex", herramienta: "codex", propia: false, plan: "mensual", planEscrito: true, precio: 11, moneda: "USD", renovacion: "mensual", proximo: enChile(ahora + 21 * DIA),
    limites: [{ nombre: "Límite semanal", minutos: 10_080, usado: 17, renueva: ahora + 5.1 * DIA }], leido: ahora - 12 * MIN, origen: "programa" },
];
export function consumo(id, ahora) {
  const k = id === "claude" ? 3 : 1;
  const suma = (n) => ({ respuestas: 5 * n, entrada: 1100 * n, salida: 4300 * n, releida: 640_000 * n, guardada: 26_000 * n });
  const veces = Array.from({ length: 30 }, (_, i) => Math.floor(azar(`${id}-uso-${i}`) * 9) * k);
  const total = veces.reduce((a, b) => a + b, 0);
  const reparto = (partes, llave) => partes.map(([nombre, parte]) => ({ [llave]: nombre, ...suma(Math.round(total * parte)) }));
  return {
    dias: veces.map((n, i) => ({ dia: ahora - (29 - i) * DIA, ...suma(n) })), total: suma(total),
    proyectos: reparto(id === "claude" ? [["Tienda-de-ejemplo", 0.55], ["Bodega-de-ejemplo", 0.3], [null, 0.15]] : [["Tienda-de-ejemplo", 1]], "proyecto"),
    modelos: reparto(id === "claude" ? [["opus", 0.6], ["sonnet", 0.3], ["haiku", 0.1]] : [["codex", 1]], "modelo"),
  };
}
export function herramientas(ahora) {
  const una = (id, nombre, tope, extra) => {
    const dias = Array.from({ length: 30 }, (_, i) => ({ dia: ahora - (29 - i) * DIA, sesiones: Math.floor(azar(`${id}-s-${i}`) * tope) }));
    return { id, nombre, instalada: true, activas: 0, semana: dias.slice(-7).reduce((n, d) => n + d.sesiones, 0), total: dias.reduce((n, d) => n + d.sesiones, 0), ultima: ahora - 26 * MIN, dias, modelo: null, esfuerzo: null, tareas: [], habilidades: [], automatizaciones: 0, agentes: [], proyectos: [], ...extra };
  };
  return [
    una("claude", "Claude Code", 7, { activas: 1, modelo: "opus", esfuerzo: "medium",
      agentes: [{ nombre: "vigía", modelo: "haiku", descripcion: "Busca en el código y dice dónde está cada cosa." }, { nombre: "maestro", modelo: "sonnet", descripcion: "Escribe los cambios ya decididos." }, { nombre: "revisor", modelo: "opus", descripcion: "Revisa lo que toca pagos o accesos antes de darlo por listo." }],
      proyectos: [["Tienda-de-ejemplo", 14, 2], ["Bodega-de-ejemplo", 9, 0], ["Juego-de-ejemplo", 4, 0]].map(([nombre, sesiones, copias]) => ({ nombre, carpeta: true, sesiones, copias, ultima: ahora - DIA })) }),
    una("codex", "Codex", 4, {}),
  ];
}


export const FALLA = {
  clave: "app-quillay", titulo: "Vivero Quillay dejó de responder", detalle: "Tres intentos seguidos sin respuesta. Es una app inventada para practicar.", destino: "#/apps/quillay", gravedad: 1,
};
export const ARREGLO = "Se quedó sin memoria al armar un informe grande y se cerró. La reinicié y volvió a responder. Dejé una corrección en una rama, con su prueba, para que Gervasio la revise.";
export const PASOS = [
  "Leo el registro de Vivero Quillay: se cerró sola al armar un informe.",
  "Se quedó sin memoria. Reviso los últimos cambios y ninguno toca el arranque.",
  "La reinicio y espero su primera respuesta.",
  "Respondió bien. Preparo una corrección en una rama, con su prueba.",
];
const cerrados = (ahora) => [
  { titulo: "Un enlace de Vivero Quillay llevaba a una página borrada", resultado: "Lo cambié por la dirección nueva en una rama. Gervasio la revisó y se publicó.", estado: "resuelto", hace: 1.8 * DIA },
  { titulo: "Las pruebas de Vivero Quillay fallaron en main", resultado: "Una prueba dependía de la hora del día. Ahora usa una hora fija.", estado: "resuelto", hace: 4.1 * DIA },
  { titulo: "Vivero Quillay tardó demasiado en encender", resultado: null, estado: "solo", hace: 6.6 * DIA },
].map((c, i) => ({ id: i + 1, clave: `antes-${i}`, detalle: "", destino: "#/problemas", gravedad: 2, resultado: c.resultado, titulo: c.titulo, estado: c.estado, abierto: ahora - c.hace - 25 * MIN, cerrado: ahora - c.hace, intentos: 1 }));

const REGISTRO = [
  [0.6, "suceso", FALLA.titulo, FALLA.detalle, "falló"], [0.8, "accion", "Encender Vivero Quillay", "Respondió en 6,4 s.", "hecho"], [9, "suceso", "Vivero Quillay se durmió", "Cinco minutos sin visitas.", "hecho"],
  [43, "suceso", "Resuelto: un enlace de Vivero Quillay llevaba a una página borrada", null, "hecho"], [52, "accion", "Extender CAJA-MSTR-7QWN", "12 meses", "hecho"],
  [98, "suceso", "Resuelto: las pruebas de Vivero Quillay fallaron en main", null, "hecho"], [99, "suceso", "Falló «Vivero Quillay» en main", "Una prueba dependía de la hora.", "falló"], [121, "accion", "Rechazar una postulación", "Agencia Corchea Azul", "hecho"],
];

export function crear(ahora = Date.now()) {
  return {
    version: 3, creado: ahora, sesion: false, siguiente: 100, tareas: [],
    practica: { estado: "caida", desde: ahora - 38 * MIN, inicio: null, medidas: [] },
    problemas: [{ ...FALLA, id: 10, estado: "detectado", abierto: ahora - 36 * MIN, cerrado: null, resultado: null, intentos: 0 }, ...cerrados(ahora)], encargo: null, encargos: 6,
    registro: REGISTRO.map(([horas, tipo, titulo, detalle, resultado], i) => ({ id: 90 - i, momento: ahora - horas * HORA, tipo, titulo, detalle, resultado })),
    suscripciones: suscripciones(ahora), empleo: empleo(ahora), cuentas: cuentas(ahora), cuentasLeidas: ahora - 12 * MIN,
    locales: { propia: false, tarea: null, abiertas: [] }, leyendo: {},
  };
}
export { sumar };
