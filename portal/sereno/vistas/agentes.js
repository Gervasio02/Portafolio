import { leer } from "../api.js";
import { h } from "../dom.js";
import { corto, cuando, dia, diaLargo, fecha, fechaHora, hora, numero, plural } from "../formato.js";
import { avance, barras, columnas } from "../graficos.js";
import { accion, ANGOSTA, aviso, comoTabla, datos, encabezado, formulario, glifo, marca, plegable, seccion, vacio } from "../piezas.js";

const MODELO = /(opus|sonnet|haiku|fable)-?([\d-]*)/i;
const modelo = (texto) => {
  if (texto === "sin-modelo") return "Modelo sin dato";
  const [, familia, version] = texto?.match(MODELO) ?? [];
  const numeros = version?.replace(/-?\d{8}$/, "").replace(/-$/, "").replaceAll("-", ".");
  return familia ? `${familia[0].toUpperCase()}${familia.slice(1).toLowerCase()}${numeros ? ` ${numeros}` : ""}` : texto ?? "El del chat";
};
const ESFUERZO = { low: "bajo", medium: "medio", high: "alto", xhigh: "muy alto", max: "máximo" };
const ORIGEN = { sesion: "anotado por una sesión de Claude", linea: "de la línea de estado de Claude Code", mano: "escrito por ti", codex: "de los registros de Codex" };
const PROGRAMA = { claude: "Claude Code", codex: "Codex" };
const enNube = () => false;
const equipo = () => (enNube() ? "tu PC" : "este computador");
const enElCelular = () => false;
const PAGINAS = {
  claude: { cobro: ["https://claude.ai/settings/billing", "la facturación de Claude"], uso: ["https://claude.ai/settings/usage", "tu página de uso de Claude"] },
  codex: { cobro: ["https://chatgpt.com/", "ChatGPT, en Configuración y Facturación"], uso: null },
};
const CADA = { mensual: "al mes", anual: "al año", no: "" };
const enlace = ([href, texto]) => h("a", { href }, texto);


const editar = (cuenta, recargar) => formulario({
  titulo: cuenta ? `Editar ${cuenta.nombre}` : "Agregar una cuenta", detalle: "Queda guardado en Sereno. La fecha avanza sola en cada renovación.",
  ruta: "/cuentas", listo: () => (aviso("Cuenta guardada."), recargar()), preparar: (d) => ({ ...d, id: cuenta?.id }),
  campos: [
    { nombre: "nombre", texto: "Nombre", valor: cuenta?.nombre, largo: 40 },
    { nombre: "plan", texto: "Plan", valor: cuenta?.planEscrito || !cuenta?.plan ? cuenta?.plan : "", largo: 30, ayuda: cuenta?.plan && !cuenta.planEscrito ? `En blanco se usa el detectado: ${cuenta.plan}.` : null },
    { nombre: "precio", texto: "Precio", valor: cuenta?.precio, tipo: "number", teclado: "decimal", corto: true },
    { nombre: "moneda", texto: "Moneda", valor: cuenta?.moneda ?? "USD", corto: true, opciones: [["USD", "Dólares"], ["CLP", "Pesos chilenos"], ["EUR", "Euros"]] },
    { nombre: "renovacion", texto: "Se renueva", valor: cuenta?.renovacion ?? "mensual", corto: true, opciones: [["mensual", "Cada mes"], ["anual", "Cada año"], ["no", "No se renueva"]] },
    { nombre: "proximo", texto: "Próximo cobro o término", valor: cuenta?.proximo, tipo: "date", corto: true },
  ],
  extra: (cerrar) => cuenta?.propia && accion("Quitar", "/cuentas/quitar", { cuerpo: { id: cuenta.id }, confirmar: { titulo: `¿Quitar ${cuenta.nombre}?`, detalle: "Se borran su plan, su cobro y los usos anotados en este panel. Tu cuenta con el proveedor no cambia.", boton: "Quitar" }, listo: () => (cerrar(), recargar(), "Cuenta quitada.") }),
});

const anotarUso = (cuenta, recargar) => formulario({
  titulo: `Anotar el uso de ${cuenta.nombre}`, detalle: PAGINAS[cuenta.herramienta]?.uso ? ["Cópialo de ", enlace(PAGINAS[cuenta.herramienta].uso), ". Deja en blanco lo que no sepas."] : "Deja en blanco lo que no sepas.",
  ruta: "/cuentas/uso", listo: () => (aviso("Uso anotado."), recargar()),
  preparar: (d) => {
    const iso = (t) => (t ? new Date(t).toISOString() : null);
    return { id: cuenta.id, cinco: d.cinco, cincoRenueva: iso(d.cincoRenueva), semana: d.semana, semanaRenueva: iso(d.semanaRenueva) };
  },
  campos: [
    { nombre: "cinco", texto: "Límite de 5 horas (%)", tipo: "number", teclado: "decimal", corto: true }, { nombre: "cincoRenueva", texto: "Se renueva (5 horas)", tipo: "datetime-local", corto: true },
    { nombre: "semana", texto: "Límite semanal (%)", tipo: "number", teclado: "decimal", corto: true }, { nombre: "semanaRenueva", texto: "Se renueva (semanal)", tipo: "datetime-local", corto: true },
  ],
});


const medidor = (valor, clase = "") => h("div", { clase: `medidor ${clase}`, "aria-hidden": "true" }, h("i", { estilo: { width: `${Math.min(100, Math.max(0, valor))}%` } }));
const precio = ({ precio: n, moneda, renovacion }) => (n === null ? null : `${new Intl.NumberFormat("es-CL", { style: "currency", currency: moneda, currencyDisplay: "code", maximumFractionDigits: moneda === "CLP" ? 0 : 2 }).format(n)} ${CADA[renovacion]}`.trim());

function cobro(cuenta) {
  const { cobro: c } = cuenta;
  const pagina = PAGINAS[cuenta.herramienta]?.cobro;
  if (!c) {
    return h("div", null, h("h3", null, "Próximo cobro"), h("strong", null, "Sin dato"),
      h("p", null, "Ningún programa lo entrega. ", pagina ? ["Míralo en ", enlace(pagina), " y escríbelo con «Editar»."] : "Escríbelo con «Editar»."), precio(cuenta) && h("p", null, precio(cuenta)));
  }
  const termino = c.dias < 0;
  const falta = c.dias === 0 ? "Hoy" : c.dias === 1 ? "Mañana" : termino ? "Terminó" : `En ${plural(c.dias, "día", "días")}`;
  return h("div", null, h("h3", null, c.seRenueva ? "Próximo cobro" : "Término del plan"), h("strong", null, falta),
    c.periodo && medidor(((c.periodo - c.dias) / c.periodo) * 100),
    h("p", null, fecha(c.fecha), c.periodo ? `. Quedan ${c.dias} de los ${c.periodo} días del período.` : "."),
    h("p", null, precio(cuenta) ?? "Precio sin dato", ". Escrito por ti."));
}

const deDonde = (l, cuenta) => (l.origen === "programa" ? `automático, desde ${PROGRAMA[cuenta.herramienta]}` : ORIGEN[l.origen]);
function ritmo(l) {
  if (!l.ritmo || l.usado >= 100) return null;
  const porDia = l.minutos > 1440;
  const valor = l.ritmo.porHora * (porDia ? 24 : 1);
  const paso = valor < 0.05 ? "Sin avance" : `Ritmo ${l.ritmo.reciente ? "reciente" : "promedio"}: ${numero(valor, 1)} % por ${porDia ? "día" : "hora"}`;
  const llegada = l.agota ? ` A este ritmo llegas al 100 % el ${diaLargo(l.agota)} a las ${hora(l.agota)}.` : valor >= 0.05 ? ` A este ritmo se renueva con ${numero(l.alFinal)} % usado.` : "";
  return h("p", null, `${paso}.${llegada}`);
}
function limite(l, cuenta) {
  if (l.vencida) {
    return h("div", null, h("h3", null, l.nombre), h("strong", null, "Ya se renovó"),
      h("p", null, `Falta una lectura nueva. La última fue ${numero(l.usado, 1)} % el ${fechaHora(l.momento)}, ${deDonde(l, cuenta)}.`));
  }
  const enCurso = l.renueva && l.avance.length > 1;
  const nivel = l.usado >= 95 ? "lleno" : l.usado > 80 ? "poca" : "";
  const renueva = l.renueva && (l.renueva - Date.now() < 20 * 3_600_000 ? `a las ${hora(l.renueva)}` : `el ${diaLargo(l.renueva)} a las ${hora(l.renueva)}`);
  return h("div", null, h("h3", null, l.nombre), h("strong", null, `${numero(l.usado, 1)} % usado`), medidor(l.usado, nivel),
    nivel && h("p", null, marca("aviso", nivel === "lleno" ? "caida" : "aviso", l.usado >= 100 ? "Agotado" : nivel === "lleno" ? "Casi agotado" : "Queda poco")),
    h("p", null, renueva ? `Se renueva ${renueva}.` : "Renovación sin dato."),
    ritmo(l),
    enCurso && avance(l.avance, { inicio: l.renueva - l.minutos * 60_000, fin: l.renueva, nombre: `${l.nombre} de ${cuenta.nombre}`, hasta: l.ritmo && l.usado < 100 ? l.agota ?? l.renueva : null, final: l.agota ? 100 : l.alFinal }),
    enCurso && comoTabla(`avance-${cuenta.id}-${l.nombre}`, ["Lectura", "Usado"], l.avance.slice(-60).reverse().map((p) => [fechaHora(p.momento), `${numero(p.usado, 1)} %`]), `${l.nombre} de ${cuenta.nombre}`),
    h("p", null, "Leído ", cuando(l.momento), `, ${deDonde(l, cuenta)}.`));
}
const sinLimites = (cuenta) => h("div", null, h("h3", null, "Límites de uso"), h("strong", null, cuenta.anteriores.length ? "No vigentes" : "Sin dato"),
  cuenta.anteriores.length ? h("p", null, `Antes de desactivarse: ${cuenta.anteriores.map((l) => `${l.nombre.toLowerCase()}, ${numero(l.usado, 1)} % el ${fechaHora(l.momento)}`).join("; ")}.`)
    : h("p", null, cuenta.enlace ? "Se llenan solos cuando la cuenta se pueda leer. Mientras tanto sirve «Anotar uso»." : "Usa «Anotar uso» para escribirlos."));

function enlaceCon(cuenta, { lectura, orden, recargar }) {
  const { enlace } = cuenta;
  const programa = PROGRAMA[cuenta.herramienta];
  if (!programa) return null;
  if (!enlace) return h("p", { clase: "frescura" }, lectura.leyendo ? `Preguntando a ${programa}…` : "Todavía sin lectura automática.");
  const avisar = (titulo, ...resto) => h("div", { clase: "enlace-cuenta" }, h("p", null, marca("aviso", "aviso", titulo)), resto);
  if (enlace.estado === "desactivada") return avisar("Sin suscripción activa.", h("p", null, "Lo informa OpenAI. Sereno lo vuelve a mirar una vez al día, o con «Actualizar ahora», y no lo cuenta como falla."));
  if (enlace.estado === "falta-enlazar") {
    return avisar("Falta enlazar", enElCelular() || !orden ? h("p", null, `En el computador, inicia sesión en ${programa}. El comando está en esta misma pantalla.`)
      : [h("p", null, `${programa} no tiene tu sesión en este computador.`), h("pre", null, h("code", null, orden)), h("p", null, "Después pulsa «Actualizar ahora».")]);
  }
  if (enlace.estado === "detenida") {
    return avisar("Lectura automática detenida", h("p", null, enlace.motivo ?? "El panel dejó de preguntar para no gastar tu plan."),
      enNube() ? null : !enElCelular() && accion("Volver a leer", "/cuentas/reanudar", { clave: "reanudar", confirmar: { titulo: "¿Volver a leer el uso de Claude?", detalle: "Si la consulta vuelve a gastar tokens, se detendrá otra vez.", boton: "Volver a leer" }, listo: () => (recargar(), "Lectura terminada.") }));
  }
  return enlace.estado === "conectada" ? null : avisar(enlace.motivo ?? "No se pudo leer.", h("p", null, enlace.proximo ? `Próximo intento a las ${hora(enlace.proximo)}. ` : "", cuenta.limites.length ? "Abajo queda lo último que se supo." : ""));
}

const proyecto = (nombre) => (nombre ? nombre.replaceAll("-", " ") : "Sin carpeta de proyecto");
const nuevos = (t) => t.entrada + t.guardada + t.salida;
const tokens = (n) => `${corto(n)} tokens`;
function consumo(cuenta, lectura) {
  const c = cuenta.consumo;
  if (!c) return null;
  if (!c.total.respuestas) {
    return h("p", { clase: "frescura" }, lectura.leyendo || lectura.avance !== null ? "Leyendo el historial de este computador…" : lectura.error ?? `Sin consumo en ${equipo()} en los últimos 30 días.`);
  }
  const fila = (nombre, t) => [nombre, numero(t.respuestas), numero(t.entrada + t.guardada), numero(t.releida), numero(t.salida)];
  const titulos = ["Respuestas", "Entrada nueva", "Entrada releída", "Salida"];
  const cuerpo = h("div", { clase: "par" },
    h("div", null, h("p", { clase: "frescura" }, `${tokens(nuevos(c.total))} nuevos en 30 días`),
      columnas(c.dias.map((d) => ({ dia: d.dia, valor: nuevos(d) })), { nombre: `Consumo de ${cuenta.nombre}`, unidad: tokens, escala: corto, alto: 110 }),
      comoTabla(`consumo-${cuenta.id}`, ["Día", ...titulos], c.dias.filter((d) => d.respuestas).reverse().map((d) => fila(dia(d.dia), d)), `Tokens de ${cuenta.nombre} por día`)),
    h("div", null, h("p", { clase: "frescura" }, "Por modelo, en los mismos 30 días"),
      cuenta.enlace?.tokens30 && h("p", { clase: "frescura" }, `En toda la cuenta, según OpenAI: ${tokens(cuenta.enlace.tokens30)} en 30 días.`),
      barras(c.modelos.slice(0, 6).map((m) => ({ nombre: modelo(m.modelo), valor: nuevos(m), texto: corto(nuevos(m)) }))),
      comoTabla(`modelos-${cuenta.id}`, ["Modelo", ...titulos], c.modelos.map((m) => fila(modelo(m.modelo), m)), `Tokens de ${cuenta.nombre} por modelo`),
      h("p", { clase: "frescura aparte" }, "Por proyecto, en los mismos 30 días"),
      barras(c.proyectos.slice(0, 6).map((p) => ({ nombre: proyecto(p.proyecto), valor: nuevos(p), texto: corto(nuevos(p)) }))),
      comoTabla(`proyectos-${cuenta.id}`, ["Proyecto", ...titulos], c.proyectos.map((p) => fila(proyecto(p.proyecto), p)), `Tokens de ${cuenta.nombre} por proyecto`)));
  return ANGOSTA.matches ? plegable(`consumo-de-${cuenta.id}`, `Consumo: ${tokens(nuevos(c.total))} en 30 días`, null, cuerpo) : cuerpo;
}

const tarjeta = (cuenta, lectura, recargar, enlazar) => h("section", { clase: "cuenta" },
  h("div", { clase: "cabeza" }, h("h2", null, cuenta.nombre), h("span", null, cuenta.plan ? `Plan ${cuenta.plan[0].toUpperCase()}${cuenta.plan.slice(1)}` : "Plan sin dato"),
    h("div", { clase: "acciones" },
      cuenta.enlace?.estado !== "conectada" && h("button", { type: "button", clase: "boton", "data-k": `uso-${cuenta.id}`, "aria-label": `Anotar uso de ${cuenta.nombre}`, onclick: () => anotarUso(cuenta, recargar) }, "Anotar uso"),
      h("button", { type: "button", clase: "boton", "data-k": `editar-${cuenta.id}`, "aria-label": `Editar ${cuenta.nombre}`, onclick: () => editar(cuenta, recargar) }, "Editar"))),
  enlaceCon(cuenta, enlazar),
  cuenta.porCompletar && h("p", { clase: "completar" }, glifo("aviso"), h("span", null, `Falta ${[cuenta.precio === null && "el precio", !cuenta.proximo && "el próximo cobro"].filter(Boolean).join(" y ")}. Ningún programa lo entrega: escríbelo con «Editar».`)),
  h("div", { clase: "topes" }, cobro(cuenta), cuenta.limites.length ? cuenta.limites.map((l) => limite(l, cuenta)) : sinLimites(cuenta)),
  consumo(cuenta, lectura));

export const agentes = {
  temas: ["consumo", "enlaces"],
  cadaMinuto: true,
  cargar: (_, uso) => leer("/agentes", { uso }),
  dibujar({ herramientas, cuentas, consumo: lectura, enlaces, ordenes }, { recargar }) {
    const [claude] = herramientas;
    const sueltas = claude.proyectos.find((p) => !p.carpeta);
    const proyectos = claude.proyectos.filter((p) => p.carpeta).sort((a, b) => b.sesiones - a.sesiones);
    return h("div", null,
      encabezado("Agentes", "Tus cuentas de IA, cuánto llevas usado y con quién trabajas. Nada de lo que conversas se guarda ni se muestra.",
        h("div", { clase: "acciones" }, !enNube() && accion("Actualizar ahora", "/cuentas/actualizar", { clave: "actualizar-cuentas", listo: () => (recargar(), "Lectura terminada.") }),
          h("button", { type: "button", clase: "boton", "data-k": "agregar-cuenta", onclick: () => editar(null, recargar) }, "Agregar cuenta"))),
      h("p", { clase: "frescura" }, enlaces.leyendo ? "Preguntando a Claude Code y Codex…" : enlaces.momento ? h("span", null, "Cuentas leídas ", cuando(enlaces.momento), enNube() ? "." : ". Se releen cada 5 minutos con el panel a la vista y cada 30 sin nadie mirando.") : enNube() ? "Cuentas sin leer todavía." : "Cuentas sin leer todavía."),
      enlaces.error && h("p", { clase: "frescura" }, glifo("aviso"), h("span", null, `No se pudieron leer las cuentas. ${enlaces.error}`)),
      lectura.avance !== null && h("p", { clase: "frescura" }, `Leyendo los registros de este computador: ${Math.round(lectura.avance * 100)} %.`),
      lectura.error && h("p", { clase: "frescura" }, glifo("aviso"), h("span", null, `No se pudo leer el consumo. ${lectura.error}`)),
      cuentas.map((c) => tarjeta(c, lectura, recargar, { lectura: enlaces, orden: ordenes[c.herramienta], recargar })),
      h("p", { clase: "frescura" }, `El consumo es una estimación con los registros de ${equipo()}: no incluye el celular, la web ni otros equipos, y no equivale al porcentaje del plan. «Releída» es contexto repetido, que pesa menos.`),
      h("div", { clase: "par" }, herramientas.map((x) => plegable(`sesiones-${x.id}`, `Sesiones de ${x.nombre}`, null, !x.instalada ? vacio(enNube() ? "Sin datos de tu PC" : "No está en este computador") : [
        h("p", { clase: "situacion" }, x.activas ? marca("en-linea", "en-linea", plural(x.activas, "sesión con actividad ahora", "sesiones con actividad ahora")) : marca("dormida", "dormida", "Sin actividad ahora"),
          h("span", null, x.ultima ? ["Última vez ", cuando(x.ultima)] : "")),
        columnas(x.dias.map((d) => ({ dia: d.dia, valor: d.sesiones })), { nombre: `Sesiones de ${x.nombre}`, unidad: (n) => plural(n, "sesión", "sesiones"), alto: 96 }),
        h("p", { clase: "frescura" }, "Cada sesión cuenta en el día de su última actividad."),
        comoTabla(`dias-${x.id}`, ["Día", "Sesiones"], x.dias.filter((d) => d.sesiones).reverse().map((d) => [dia(d.dia), String(d.sesiones)]), `Sesiones de ${x.nombre} por día`),
        datos(["Esta semana", plural(x.semana, "sesión", "sesiones")], ["Guardadas", plural(x.total, "sesión", "sesiones")],
          x.modelo && ["Modelo principal", `${modelo(x.modelo)}${x.esfuerzo ? `, razonamiento ${ESFUERZO[x.esfuerzo] ?? x.esfuerzo}` : ""}`],
          x.habilidades?.length > 0 && ["Habilidades propias", x.habilidades.join(", ")],
          x.automatizaciones > 0 && ["Automatizaciones", String(x.automatizaciones)],
          x.tareas?.length > 0 && ["Tareas programadas", x.tareas.join(", ")]),
      ]))),
      plegable("agentes", "Tus agentes de Claude Code", "A quién delega el modelo principal.",
        claude.agentes.length ? h("ul", { clase: "agentes" }, claude.agentes.map((a) => h("li", null, h("strong", null, a.nombre), h("span", { clase: "modelo" }, modelo(a.modelo)), h("p", null, a.descripcion ?? "Sin descripción.")))) : vacio("No tienes agentes propios")),
      plegable("proyectos", "En qué han trabajado", "Sesiones de Claude Code guardadas, por carpeta.",
        proyectos.length ? barras(proyectos.slice(0, 8).map((p) => ({ nombre: p.nombre.replaceAll("-", " "), valor: p.sesiones, texto: String(p.sesiones) }))) : vacio("Sin sesiones guardadas"),
        sueltas && h("p", { clase: "frescura" }, `Aparte, ${plural(sueltas.sesiones, "sesión no tiene", "sesiones no tienen")} una carpeta de proyecto.`)));
  },
};
