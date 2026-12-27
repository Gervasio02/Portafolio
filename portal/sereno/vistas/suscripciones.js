import { enviar, leer } from "../api.js";
import { h } from "../dom.js";
import { cuando, DIA, fecha, HORA, hora, plural, transcurrido } from "../formato.js";
import { accion, aviso, encabezado, glifo, marca, plegable, vacio } from "../piezas.js";
import { calcular, seSuma } from "../plazos.js";

const PLANES = { prueba: "Prueba", semana: "Una semana", mes: "Un mes", ano: "Un año", indefinida: "Indefinida", personalizada: "Otra duración" };
const ACCIONES = { prueba: "Empezó la prueba", activar: "Activada", suspender: "Suspendida", reanudar: "Reanudada", datos: "Datos editados", codigo: "Código manual", registrar: "Registrado a mano" };
const ENVIANDO = { activar: "Activando", suspender: "Suspendiendo", reanudar: "Reanudando", datos: "Guardando", codigo: "Pidiendo el código" };
const TARDA = "Si Laboratorios está durmiendo, puede tardar cerca de un minuto.";
const PAGINA = 40;
const exacta = (t) => `${fecha(t)}, ${hora(t)}`;
const conFechas = (t) => t.replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z/g, (f) => exacta(f));

function situacion(f) {
  if (f.estado === "suspendida") return ["aviso", "aviso", "Suspendida"];
  if (f.estado === "vencida") return ["caida", "caida", f.tipo === "prueba" ? "Prueba vencida" : "Vencida"];
  return f.tipo === "prueba" ? ["despertando", "despertando", "En prueba"] : ["bien", "en-linea", "Activa"];
}
function plazo(f) {
  if (!f.vence) return "Sin vencimiento";
  const falta = Date.parse(f.vence) - Date.now();
  const lapso = Math.abs(falta);
  const cuanto = lapso >= 2 * DIA ? `${Math.floor(lapso / DIA)} días` : lapso >= HORA ? plural(Math.floor(lapso / HORA), "hora", "horas") : "menos de una hora";
  const resta = falta > 0 ? `en ${cuanto}` : `hace ${cuanto}`;
  return `${falta > 0 ? "Vence" : "Venció"} el ${exacta(f.vence)} (${resta})`;
}


const CORTE = "Se cortó la conexión con Sereno. Revisa la lista antes de repetir.";
const siFalla = (falla) => (falla.estado ? falla.message : CORTE);
function dialogoLento({ titulo, detalle, cuerpo, boton, ruta, datos, listo, recargar }) {
  const estado = h("p", { clase: "error", role: "alert" });
  const espera = h("p", { clase: "espera", role: "status" });
  const guardar = h("button", { type: "submit", clase: "boton principal" }, boton);
  const cancelar = h("button", { type: "button", clase: "boton", onclick: () => dialogo.close() }, "Cancelar");
  const form = h("form", { novalidate: true, clase: "campos" }, h("h2", { id: "dialogo-titulo" }, titulo), detalle && h("p", null, detalle), cuerpo, estado, espera, h("div", { clase: "acciones" }, cancelar, guardar));
  const dialogo = h("dialog", { clase: "dialogo", "aria-labelledby": "dialogo-titulo" }, form);
  form.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    const envio = datos?.(form) ?? {};
    if (guardar.disabled) return;
    estado.textContent = "";
    const campos = [...form.elements].filter((e) => e !== cancelar && !e.disabled);
    const trabar = (si) => campos.forEach((e) => (e.disabled = si));
    trabar(true);
    cancelar.textContent = "Cerrar";
    const inicio = Date.now();
    espera.replaceChildren(`${TARDA} `, h("span", { "data-desde": inicio }, transcurrido(inicio)));
    try {
      const respuesta = await enviar(ruta, envio);
      dialogo.close();
      if (!document.querySelector(".armazon")) return;
      listo(respuesta);
      recargar();
    } catch (falla) {
      if ([403, 422, 423, 428, 429].includes(falla.estado) && dialogo.open) {
        estado.textContent = falla.message;
        trabar(false);
        cancelar.textContent = "Cancelar";
        espera.replaceChildren();
        return;
      }
      dialogo.close();
      aviso(siFalla(falla), true);
      recargar();
    }
  });
  dialogo.addEventListener("close", () => dialogo.remove());
  document.body.append(dialogo);
  dialogo.showModal();
  return { form, guardar };
}

const campo = (nombre, texto, largo, valor) => h("div", { clase: "campo" }, h("label", { for: `s-${nombre}` }, texto),
  h("input", { id: `s-${nombre}`, name: nombre, value: valor, maxlength: largo, autocomplete: "off", disabled: valor === undefined, "aria-describedby": valor === undefined ? `s-${nombre}-falta` : null }),
  valor === undefined && h("small", { id: `s-${nombre}-falta` }, "Se ve cuando termine de leer Laboratorios."));
const deCliente = (f) => [campo("cliente", "Cliente (opcional)", 80, f.cliente), campo("contacto", "Correo o teléfono (opcional)", 120, f.contacto), campo("nota", "Nota (opcional)", 300, f.nota)];
const leerCliente = (d, f) => Object.fromEntries(["cliente", "contacto", "nota"].filter((c) => f[c] !== undefined && d.get(c).trim() !== f[c]).map((c) => [c, d.get(c)]));

function activar(f, recargar, corregir = false) {
  const sigue = seSuma(f);
  const verbo = corregir ? "Corregir el plazo" : sigue ? "Extender" : "Activar";
  const anterior = h("p", { clase: "previa", role: "status" });
  const plan = h("select", { id: "s-plan", name: "plan" }, ["semana", "mes", "ano", "indefinida", "personalizada"].map((p) => h("option", { value: p, selected: p === "mes" }, PLANES[p])));
  const otra = h("div", { clase: "otra", hidden: true },
    h("div", { clase: "campo corto" }, h("label", { for: "s-cantidad" }, "Cantidad"), h("input", { id: "s-cantidad", name: "cantidad", type: "number", inputmode: "numeric", min: 1, max: 3650, step: 1, value: 15 })),
    h("div", { clase: "campo corto" }, h("label", { for: "s-unidad" }, "Unidad"), h("select", { id: "s-unidad", name: "unidad" }, h("option", { value: "dias" }, "Días"), h("option", { value: "meses" }, "Meses"))));
  const elegido = (form) => {
    const d = new FormData(form);
    const p = d.get("plan");
    return { plan: p, ...(p === "personalizada" && { cantidad: Number(d.get("cantidad")), unidad: d.get("unidad") }), ...(corregir && { reemplazar: true }) };
  };
  const { form, guardar } = dialogoLento({
    titulo: corregir ? `Corregir el plazo de ${f.codigo}` : `${verbo} ${f.codigo}`, detalle: f.cliente ? `${f.nombre}, ${f.cliente}` : f.nombre, boton: verbo,
    cuerpo: [h("div", { clase: "campo" }, h("label", { for: "s-plan" }, "Duración"), plan), otra,
      anterior, deCliente(f)],
    ruta: `/suscripciones/${f.id}/activar`, recargar,
    datos: (formulario) => ({ ...elegido(formulario), ...leerCliente(new FormData(formulario), f), revision: f.revision }),
    listo: ({ equipo }) => aviso(equipo.vence ? `${f.codigo} quedó activa hasta el ${exacta(equipo.vence)}.` : `${f.codigo} quedó activa, sin vencimiento.`),
  });
  const mostrar = () => {
    otra.hidden = plan.value !== "personalizada";
    const cuenta = calcular(f, elegido(form));
    guardar.disabled = !cuenta;
    anterior.replaceChildren(...(!cuenta ? ["Escribe la duración: de 1 a 3650 días o de 1 a 120 meses."] : [
      h("strong", null, cuenta.vence ? `Quedaría hasta el ${exacta(cuenta.vence)}` : "Quedaría sin vencimiento"),
      h("span", null, [cuenta.suma ? `Se suma al tiempo que le queda: hoy vence el ${exacta(f.vence)}.` : cuenta.vence ? `Cuenta desde ahora.${corregir ? ` Reemplaza la fecha actual: ${exacta(f.vence)}.` : ""}` : "",
        f.tipo === "suscripcion" && !f.vence && cuenta.vence ? "Hoy no tiene vencimiento: con esto pasa a tenerlo." : "", f.estado === "suspendida" ? "También quita la suspensión." : ""].filter(Boolean).join(" "))]));
  };
  form.addEventListener("input", mostrar);
  mostrar();
}


const editar = (f, recargar) => dialogoLento({
  titulo: `Datos de ${f.codigo}`, detalle: "No cambia la duración.", cuerpo: deCliente(f), boton: "Guardar", ruta: `/suscripciones/${f.id}/datos`, recargar,
  datos: (form) => ({ ...leerCliente(new FormData(form), f), revision: f.revision }), listo: () => aviso("Datos guardados."),
});

const registrar = (recargar, apps) => dialogoLento({
  titulo: "Registrar un equipo sin internet", boton: "Registrar", ruta: "/suscripciones/registrar", recargar,
  detalle: "Cuando la app no logra conectarse, muestra un identificador largo para copiar. Queda en prueba; después lo activas y le entregas un código manual.",
  cuerpo: [h("div", { clase: "campo" }, h("label", { for: "s-app" }, "App"), h("select", { id: "s-app", name: "app" }, apps.map((a) => h("option", { value: a.id }, a.nombre)))),
    h("div", { clase: "campo" }, h("label", { for: "s-equipo" }, "Identificador del equipo"), h("textarea", { id: "s-equipo", name: "equipo", rows: 3, maxlength: 200, spellcheck: "false", autocomplete: "off", autocapitalize: "none" }))],
  datos: (form) => Object.fromEntries(new FormData(form)),
  listo: ({ equipo }) => {
    etapa = "todas";
    deApp = "";
    campoBuscar().value = equipo.codigo;
    aviso(`Es el ${equipo.codigo}, ${plazo(equipo).toLowerCase()}. Ahora puedes activarlo.`);
  },
});

function codigoManual(f, recargar) {
  dialogoLento({
    titulo: "Código para un cliente sin internet", recargar, boton: "Pedir el código", ruta: `/suscripciones/${f.id}/codigo`, datos: () => ({ revision: f.revision }),
    detalle: `Sirve solo en el equipo ${f.codigo} y ${f.vence ? `hasta el ${exacta(f.vence)}` : "no tiene fecha de término"}. En la muestra, el código no abre nada.`,
    listo: ({ permiso, vence }) => {
      const texto = h("textarea", { id: "s-permiso", readonly: true, rows: 6, spellcheck: "false" }, permiso);
      const copiar = h("button", { type: "button", clase: "boton principal", onclick: async () => {
        try {
          await navigator.clipboard.writeText(permiso);
          copiar.textContent = "Copiado";
        } catch {
          texto.select();
          copiar.textContent = "Cópialo a mano";
        }
      } }, "Copiar código");
      const dialogo = h("dialog", { clase: "dialogo", "aria-labelledby": "dialogo-titulo" }, h("form", { method: "dialog", clase: "campos" },
        h("h2", { id: "dialogo-titulo" }, `Código manual de ${f.codigo}`), h("p", null, vence ? `Sirve hasta el ${exacta(vence)}.` : "No caduca.", " El cliente lo pega en la app."),
        h("div", { clase: "campo" }, h("label", { for: "s-permiso" }, "Código"), texto), h("div", { clase: "acciones" }, h("button", { clase: "boton" }, "Cerrar"), copiar)));
      dialogo.addEventListener("close", () => dialogo.remove());
      document.body.append(dialogo);
      dialogo.showModal();
    },
  });
}

const orden = (f, cual, texto, confirmar, listo) => accion(texto, `/suscripciones/${f.id}/${cual}`, { clave: `${cual}-${f.id}`, cuerpo: { revision: f.revision }, siFalla, descripcion: `${texto} ${f.codigo}`, confirmar, listo });


function ficha(f, movimientos, enCurso, recargar) {
  const suyos = movimientos.filter((m) => m.equipo === f.id);
  const curso = enCurso[f.id];
  const boton = (clave, texto, alTocar, clase = "boton") => h("button", { type: "button", clase, "data-k": `${clave}-${f.id}`, "aria-label": `${texto} ${f.codigo}`, onclick: () => alTocar(f, recargar) }, texto);
  return h("li", { clase: "suscripcion" },
    h("div", { clase: "quien" }, h("h3", null, f.codigo), marca(...situacion(f))),
    h("p", { clase: "cliente" }, h("strong", null, f.cliente || "Sin nombre"), f.contacto && h("span", null, f.contacto)),
    h("p", null, plazo(f)),
    f.version === "sin conexión" ? h("p", { clase: "tenue" }, `${f.nombre}, registrado a mano.`) : h("p", { clase: "tenue" }, `${f.nombre}${f.version ? ` ${f.version}` : ""}. Última conexión `, f.visto ? cuando(f.visto) : "desconocida", "."),
    f.codigoManual && h("p", { clase: "tenue" }, `Código manual entregado el ${exacta(f.codigoManual)}.`),
    curso ? h("p", { clase: "espera", role: "status" }, glifo("despertando"), `${ENVIANDO[curso.accion]}… `, h("span", { "data-desde": curso.inicio }, transcurrido(curso.inicio)))
      : h("div", { clase: "acciones" }, boton("activar", seSuma(f) ? "Extender" : "Activar", activar, f.atencion ? "boton principal" : "boton"),
        f.estado === "suspendida"
          ? orden(f, "reanudar", "Reanudar", { titulo: `¿Reanudar ${f.codigo}?`, detalle: `${f.vence && Date.parse(f.vence) <= Date.now() ? "Quita la suspensión, pero ya venció: para que funcione tienes que activarla." : "Vuelve a funcionar en la próxima conexión del cliente."} La fecha no cambia: ${plazo(f).toLowerCase()}. ${TARDA}`, boton: "Reanudar" }, "Reanudada.")
          : orden(f, "suspender", "Suspender", { titulo: `¿Suspender ${f.codigo}?`, detalle: `En la muestra solo cambia el estado de esta ficha. ${TARDA}`, boton: "Suspender" }, "Suspendida.")),
    h("details", { "data-k": `mas-${f.id}` }, h("summary", null, "Historial y más"),
      f.nota && h("p", { clase: "nota" }, f.nota),
      f.creado && h("p", { clase: "tenue" }, `Registrado el ${exacta(f.creado)}.${f.terminos ? ` Aceptó los términos de ${mesDe(f.terminos)}.` : " Todavía no acepta los términos: lo hace al conectarse."}`),
      h("div", { clase: "acciones" }, boton("datos", "Editar datos", editar), f.tipo === "suscripcion" && seSuma(f) && boton("corregir", "Corregir el plazo", (x, r) => activar(x, r, true)), f.tipo === "suscripcion" && f.estado === "activa" && boton("codigo", "Código manual", codigoManual)),
      suyos.length ? h("ol", { clase: "movimientos" }, suyos.map((m) => h("li", null, h("strong", null, ACCIONES[m.accion] ?? "Otro cambio"), h("span", null, conFechas(m.detalle)), h("time", { datetime: m.creado }, exacta(m.creado)))))
        : h("p", { clase: "tenue" }, "Sin movimientos entre los últimos 200.")));
}

const mesDe = (t) => (/^\d{4}-(?:0[1-9]|1[0-2])$/.test(t) ? new Date(`${t}-15T12:00:00Z`).toLocaleDateString("es-CL", { month: "long", year: "numeric", timeZone: "UTC" }) : t);

const ETAPAS = {
  todas: ["Todas", () => true],
  vencer: ["Por vencer", (f) => f.estado === "activa" && f.atencion],
  activas: ["Activas", (f) => f.estado === "activa" && f.tipo === "suscripcion"],
  prueba: ["En prueba", (f) => f.estado === "activa" && f.tipo === "prueba"],
  vencidas: ["Vencidas", (f) => f.estado === "vencida"],
  suspendidas: ["Suspendidas", (f) => f.estado === "suspendida"],
};
let etapa = "todas";
let deApp = "";

const DE_UNA_VEZ = 30;
function movimientosDe({ movimientos, equipos }) {
  const nodo = (m) => {
    const f = equipos.find((x) => x.id === m.equipo);
    return h("li", null, h("strong", null, `${ACCIONES[m.accion] ?? "Otro cambio"}, ${m.codigo ?? f?.codigo ?? "equipo sin código"}`), h("span", null, [f?.cliente, conFechas(m.detalle)].filter(Boolean).join(". ")), h("time", { datetime: m.creado }, exacta(m.creado)));
  };
  const orden = [...movimientos].sort((a, b) => Date.parse(b.creado) - Date.parse(a.creado));
  const resto = orden.slice(DE_UNA_VEZ);
  return plegable("movimientos", "Movimientos", "Todo lo que se activó, cambió o suspendió, lo más nuevo primero.",
    movimientos.length ? h("ol", { clase: "movimientos" }, orden.slice(0, DE_UNA_VEZ).map(nodo)) : h("p", { clase: "tenue" }, "Todavía no hay movimientos."),
    resto.length > 0 && h("details", { "data-k": "mas-movimientos" }, h("summary", null, `Ver ${resto.length} anteriores`), h("ol", { clase: "movimientos" }, resto.map(nodo))));
}

let limite = PAGINA;
let pintar = () => {};
let buscador = null;
const campoBuscar = () => (buscador ??= h("input", { id: "s-buscar", type: "search", autocomplete: "off", spellcheck: "false", "data-k": "buscar", oninput: () => {
  limite = PAGINA;
  pintar();
} }));
export function olvidarBusqueda() {
  buscador = null;
  limite = PAGINA;
  etapa = "todas";
  deApp = "";
}
const plano = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export function calza(f, busqueda) {
  const b = plano(busqueda).trim();
  if (!b) return true;
  const codigo = b.replace(/[^a-z0-9]/g, "");
  return (codigo && plano(f.codigo).replace(/-/g, "").includes(codigo)) || plano(f.cliente).includes(b) || plano(f.contacto ?? "").includes(b);
}

function frescura(d) {
  if (d.leyendo) return h("p", { clase: "frescura", role: "status" }, glifo("despertando"), h("span", null, "Leyendo. ", TARDA, d.momento ? [" Lo que ves es de ", cuando(d.momento), "."] : ""));
  if (d.estado === "error") return h("p", { clase: "frescura" }, glifo("aviso"), h("span", null, d.error, d.momento ? [" Lo que ves es de ", cuando(d.momento), "."] : ""));
  if (d.estado === "sin-conectar" && d.leida) return h("p", { clase: "frescura" }, glifo("aviso"), h("span", null, d.motivo, " Lo que ves es de ", cuando(d.momento), "."));
  return d.momento ? h("p", { clase: "frescura" }, h("span", null, "Leído ", cuando(d.momento), ".")) : null;
}

export const suscripciones = {
  temas: ["suscripciones"],
  cadaMinuto: true,
  async cargar(_, uso) {
    const d = await leer("/suscripciones", { uso });
    const vieja = Date.now() - Math.max(d.momento ?? 0, d.intento ?? 0) > 2 * 60_000;
    if (uso && vieja && !d.leyendo && (d.porLeer || d.estado !== "sin-conectar")) enviar("/suscripciones/leer").catch(() => {});
    return d;
  },
  dibujar(d, { recargar }) {
    const caja = h("div", { clase: "resultado" });
    const presentes = d.apps.filter((a) => d.equipos.some((f) => f.app === a.id));
    if (!presentes.some((a) => a.id === deApp)) deApp = "";
    const alcance = () => d.equipos.filter((f) => (!deApp || f.app === deApp) && calza(f, campoBuscar().value));
    const etapas = Object.entries(ETAPAS).map(([clave, [texto, entra]]) => {
      const boton = h("button", { type: "button", clase: "boton", "data-k": `etapa-${clave}`, onclick: () => {
        etapa = clave;
        limite = PAGINA;
        pintar();
      } });
      return { clave, texto, entra, boton };
    });
    const filtros = h("div", { clase: "etapas" },
      h("div", { clase: "acciones", role: "group", "aria-label": "Mostrar por situación" }, etapas.map((x) => x.boton)),
      presentes.length > 1 && h("div", { clase: "campo corto" }, h("label", { for: "s-de-app" }, "App"), h("select", { id: "s-de-app", "data-k": "de-app", onchange: (evento) => {
        deApp = evento.target.value;
        limite = PAGINA;
        pintar();
      } }, h("option", { value: "" }, "Todas"), presentes.map((a) => h("option", { value: a.id, selected: a.id === deApp }, a.nombre)))));
    pintar = () => {
      const encontrados = alcance();
      for (const { clave, texto, entra, boton } of etapas) {
        boton.textContent = `${texto} ${encontrados.filter(entra).length}`;
        boton.setAttribute("aria-pressed", String(clave === etapa));
      }
      const hallados = encontrados.filter(ETAPAS[etapa][1]);
      const vistos = hallados.slice(0, limite);
      const grupo = (titulo, lista) => lista.length > 0 && [h("h2", null, titulo), h("ul", { clase: "suscripciones" }, lista.map((f) => ficha(f, d.movimientos, d.enCurso, recargar)))];
      const atender = vistos.filter((f) => f.atencion);
      caja.replaceChildren(...[
        h("p", { clase: "oculto", role: "status" }, plural(hallados.length, "equipo", "equipos")),
        grupo("Vencen pronto o vencieron hace poco", atender), grupo(atender.length ? "Los demás" : "Equipos", vistos.filter((f) => !f.atencion)),
        !hallados.length && encontrados.length > 0 && vacio(`Nada en «${ETAPAS[etapa][0]}»`, "Elige otra situación para ver los demás equipos."),
        !encontrados.length && d.equipos.length > 0 && vacio("Ningún equipo calza", d.llena ? "La lista no trae todas las pruebas. Escribe el código completo para buscarlo en Laboratorios." : "Busca por código, cliente o contacto. Si es nuevo, pulsa «Leer ahora».",
          d.llena && accion("Buscar en Laboratorios", "/suscripciones/leer", { cuerpo: () => ({ buscar: campoBuscar().value.trim().toUpperCase() }), listo: "Buscando el equipo." })),
        hallados.length > limite && h("button", { type: "button", clase: "boton", onclick: () => {
          limite += PAGINA;
          pintar();
        } }, `Ver más (quedan ${hallados.length - limite})`),
      ].flat().filter(Boolean));
    };
    pintar();
    const sinClave = d.estado === "sin-conectar" && !d.porLeer;
    return h("div", null,
      encabezado("Suscripciones", "Los equipos que usan tus apps de Windows. Busca el código que te mandó el cliente y elige cuánto dura.",
        ...(sinClave ? [] : [h("button", { type: "button", clase: "boton", "data-k": "registrar", onclick: () => registrar(recargar, d.apps) }, "Registrar equipo sin internet"), accion("Leer ahora", "/suscripciones/leer", { desactivado: d.leyendo, listo: "Los clientes son inventados." })])),
      frescura(d),
      d.ilegibles > 0 && h("p", { clase: "frescura" }, glifo("aviso"), h("span", null, `${plural(d.ilegibles, "equipo llegó", "equipos llegaron")} con datos que no se entienden y no se ${d.ilegibles === 1 ? "muestra" : "muestran"}.`)),
      d.llena && h("p", { clase: "frescura" }, glifo("aviso"), h("span", null, "Hay más de 2000 equipos: están todos tus clientes, pero no todas las pruebas.")),
      d.equipos.length ? [h("div", { clase: "campo buscar" }, h("label", { for: "s-buscar" }, "Buscar por código, cliente o contacto"), campoBuscar()), filtros, caja, movimientosDe(d)]
        : sinClave ? vacio("Falta conectar", d.motivo, h("p", null, h("a", { clase: "boton", href: "#/plataformas" }, "Ver los pasos")))
          : d.leida ? vacio("Todavía no hay equipos", "Aparecen solos cuando alguien abre una de tus apps de Windows por primera vez.") : !d.leyendo && d.estado !== "error" && vacio("Todavía sin leer", "Pulsa «Leer ahora»."));
  },
};
