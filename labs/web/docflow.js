// DocFlow: la factura sobre el escritorio de quien paga. Los datos se corrigen
// en el mismo papel y las observaciones van marcadas con lápiz encima.
import { api, botonBorrar, copiar, cuenta, descargar, dia, enviar, fecha, h, hacer, pesos, rut, zonaArchivo } from "./comun.js";
import { crearGuia } from "./guia.js";

const CAMPOS = [["supplier", "Proveedor"], ["rut", "RUT"], ["folio", "Folio"], ["date", "Fecha"], ["net", "Neto"], ["tax", "IVA"], ["total", "Total"]];
const MONTOS = ["net", "tax", "total"];
// Palabras de cada observación que apuntan a un dato, para marcarlo en el papel.
const PISTAS = { supplier: "proveedor o", rut: "RUT", folio: "folio", date: "fecha", net: "neto o|Revisa el neto", tax: "IVA dice|IVA o|Revisa el IVA", total: "total" };
const BUENA = "Proveedor: Maderas del Sur SpA\nRUT: 76.123.456-0\nFolio: 2051\nFecha: 23-11-2026\nNeto: $100.000\nIVA: $19.000\nTotal: $119.000";
const LLEGARON = [
  { id: "iva", quien: "Pinturas Andinas Ltda.", detalle: "Folio 388, $92.000", texto: "Proveedor: Pinturas Andinas Ltda.\nRUT: 76.987.654-5\nFolio: 388\nFecha: 18-11-2026\nNeto: $80.000\nIVA: $12.000\nTotal: $92.000" },
  { id: "buena", quien: "Maderas del Sur SpA", detalle: "Folio 2051, $119.000", texto: BUENA },
  { id: "repetida", quien: "Maderas del Sur SpA", detalle: "Folio 2051, segundo envío", texto: `${BUENA}\nObservación: segundo envío`, despuesDe: "buena" },
];
const ESTADOS = { review: "por revisar", approved: "aprobada", rejected: "rechazada" };
const PILAS = [["review", "Por revisar"], ["approved", "Para pagar"], ["rejected", "Rechazadas"]];
const nombrar = (f) => (f.fields.folio ? `folio ${f.fields.folio}` : "factura sin folio");

export async function montar(vista) {
  let facturas = [];
  let abierta = null;
  const consultadas = new Set(leerConsultadas());
  const titulo = h("h1", {});
  const bajada = h("p", { class: "bajada" });
  const sitioGuia = h("div");
  const llegaron = h("ul", { class: "sobres", id: "llegaron" });
  const pilas = h("div", { id: "facturas" });
  const mesa = h("div", { id: "mesa" });
  const texto = h("textarea", { id: "texto", rows: "8", maxlength: "20000", required: true, spellcheck: "false", placeholder: "Proveedor: …\nRUT: …\nFolio: …\nFecha: …\nNeto: …\nIVA: …\nTotal: …" });
  const leer = h("button", { class: "principal" }, "Leer factura");

  const guia = crearGuia({
    clave: "docflow",
    nombre: "Guía de DocFlow",
    sitio: sitioGuia,
    vacio: () => !facturas.length,
    oferta: { titulo: "¿Primera vez? Atiende la factura de Pinturas Andinas", texto: "Pide $92.000 y trae un error que cuesta plata. En seis pasos la revisas, preguntas, la corriges y decides." },
    final: "Una factura pagada con los montos correctos y otra persona puede ver quién decidió y por qué.",
    pasos: [
      { titulo: "Toma la factura de Pinturas Andinas", hacer: "Presiónala en «Llegaron hoy».", porque: "Todo lo que se paga pasa primero por esta mesa.", al: "leida-iva", ancla: '[data-sobre="iva"]', junto: ".escritorio" },
      { titulo: "Mira qué está marcado en el papel", hacer: "Presiona la observación número 1 y te llevo al dato que no calza.", porque: "Si aceptas un IVA mal calculado, el error también queda en tu contabilidad.", al: "observacion", ancla: ".observaciones button", junto: ".notas", falta: "Abre en «Por revisar» una factura que tenga observaciones." },
      { titulo: "Pregúntale al proveedor", hacer: "Presiona «Preguntar al proveedor». El mensaje sale escrito, listo para copiar.", porque: "Preguntar no compromete a nada: la factura sigue por revisar.", al: "pregunta", ancla: "#preguntar", junto: ".decision", falta: "Abre una factura en «Por revisar»." },
      { titulo: "Corrige los montos en el papel", hacer: "El proveedor respondió: el IVA es 15.200 y el total, 95.200. Escríbelos sobre la factura.", porque: "Lo que aprobaste debe ser lo mismo que después se paga.", al: "corregida", ancla: ".totales", junto: "#mesa", falta: "Abre una factura en «Por revisar»." },
      { titulo: "Decide y deja el motivo", hacer: "Escribe por qué y presiona «Aprobar pago».", porque: "En tres meses nadie se acuerda: el motivo queda junto a la decisión.", al: "aprobada", ancla: ".decision", junto: ".decision", falta: "Abre una factura en «Por revisar»." },
      { titulo: "Entrega lo aprobado", hacer: "Presiona «Descargar para contabilidad».", porque: "Es una planilla con lo que hay que pagar, sin volver a digitar nada.", al: "exportada", ancla: "#exportar", junto: ".escritorio", falta: "Aprueba una factura para poder entregarla." },
    ],
  });

  function leerConsultadas() {
    try {
      return JSON.parse(sessionStorage.getItem("labs-consultadas")) || [];
    } catch {
      return [];
    }
  }

  async function listar(abrir) {
    facturas = await api("documents");
    if (abrir !== undefined) abierta = abrir;
    if (!facturas.some((f) => f.id === abierta)) abierta = (facturas.find((f) => f.state === "review") || facturas[0])?.id ?? null;
    pintar();
  }
  const leida = (d) => (d.issues.length ? `Factura leída: ${cuenta(d.issues.length, "observación", "observaciones")}.` : "Factura leída y sin observaciones. Falta tu decisión.");

  function pintar() {
    const actual = facturas.find((f) => f.id === abierta);
    llegaron.replaceChildren(...LLEGARON.map((e) => {
      const ya = facturas.find((f) => f.source === e.texto);
      return h("li", {}, h("button", { type: "button", "data-sobre": e.id, class: ya ? "tomada" : null, onclick: (ev) => tomar(ev.currentTarget, e) },
        h("strong", {}, e.quien), h("span", {}, ya ? "Ya está en tu mesa" : e.detalle)));
    }));
    pilas.replaceChildren(...PILAS.map(([estado, nombre]) => {
      const suyas = facturas.filter((f) => f.state === estado);
      const suma = suyas.reduce((s, f) => s + (f.fields.total || 0), 0);
      return h("section", { class: "pila", "data-pila": estado },
        h("h2", {}, nombre, " ", h("span", {}, suyas.length)),
        suyas.length ? h("ul", {}, suyas.map((f) => h("li", {},
          h("button", { type: "button", class: "ficha-factura", "aria-current": f.id === abierta ? "true" : null, onclick: () => {
            abierta = f.id;
            pintar();
            mesa.scrollIntoView({ block: "nearest" });
          } }, h("strong", {}, f.fields.supplier || "Sin proveedor"), h("span", {}, `${nombrar(f)[0].toUpperCase()}${nombrar(f).slice(1)}, ${pesos(f.fields.total)}`),
            estado === "review" && consultadas.has(f.id) && h("em", {}, "Esperas respuesta"))))) : h("p", { class: "nada" }, "Ninguna"),
        estado === "approved" && suyas.length > 0 && h("div", { class: "entrega" }, h("p", {}, `Suman ${pesos(suma)}`),
          h("button", { type: "button", id: "exportar", onclick: exportarAprobadas }, "Descargar para contabilidad")));
    }));
    if (!actual) {
      titulo.textContent = "Elige una factura";
      bajada.textContent = "Toma una y la reviso contigo: RUT, fecha, IVA, total y si ya la habías recibido.";
      mesa.replaceChildren(h("div", { class: "papel en-blanco" },
        h("p", { class: "aqui" }, "Aquí va la factura que estés revisando"),
        h("div", { class: "recuadro", "aria-hidden": "true" }, h("p", {}, "RUT"), h("p", {}, "Factura electrónica"), h("p", {}, "N°")),
        h("div", { class: "lineas", "aria-hidden": "true" })));
    } else {
      const n = actual.issues.length;
      titulo.textContent = actual.state === "review" ? "¿Pagas esta factura?" : actual.state === "approved" ? "Esta se paga" : "Esta no se paga";
      bajada.textContent = actual.state !== "review" ? "La decisión ya quedó registrada." : n ? `Todavía no: hay ${cuenta(n, "dato que no calza", "cosas que no calzan")}.` : "RUT, fecha, IVA y total están en orden. Falta tu decisión.";
      mesa.replaceChildren(factura(actual));
    }
    guia.colocar();
  }

  async function tomar(boton, e) {
    const ya = facturas.find((f) => f.source === e.texto);
    if (ya) {
      abierta = ya.id;
      pintar();
    } else {
      await hacer(boton, "Leyendo la factura…", async () => {
        // El segundo envío solo se nota si el primero ya estaba en la mesa.
        const antes = LLEGARON.find((x) => x.id === e.despuesDe);
        if (antes && !facturas.some((f) => f.source === antes.texto)) await api("documents", enviar("POST", { text: antes.texto }));
        const d = await api("documents", enviar("POST", { text: e.texto }));
        await listar(d.id);
        return leida(d);
      });
    }
    mesa.scrollIntoView({ block: "nearest" });
    if (facturas.some((f) => f.source === e.texto)) guia.hecho(`leida-${e.id}`);
  }

  function factura(f) {
    const porRevisar = f.state === "review";
    const entradas = {};
    const observa = Object.fromEntries(CAMPOS.map(([c]) => [c, f.issues.findIndex((x) => new RegExp(PISTAS[c]).test(x))]));
    const mostrar = (clave, v) => (v === null || v === undefined ? "" : MONTOS.includes(clave) ? pesos(v) : clave === "rut" ? rut(v) : v);
    const campo = (clave, extra = {}) => {
      const v = f.fields[clave];
      const i = observa[clave];
      const nombre = CAMPOS.find(([c]) => c === clave)[1];
      const id = `f-${clave}`;
      const dato = porRevisar
        ? (entradas[clave] = h("input", { id, ...extra, value: mostrar(clave, v), maxlength: "200", "aria-invalid": i >= 0 ? "true" : null, "aria-describedby": i >= 0 ? `obs-${i}` : null }))
        : h("span", { class: "dato" }, clave === "date" ? dia(v) : mostrar(clave, v) || "–");
      return h("div", { class: `campo c-${clave}${porRevisar && i >= 0 ? " marcado" : ""}` },
        porRevisar ? h("label", { for: id }, clave === "folio" ? "N°" : clave === "tax" ? "IVA 19 %" : nombre, (clave === "folio" || clave === "tax") && h("span", { class: "solo-lector" }, clave === "folio" ? " de folio" : "")) : h("span", { class: "rotulo" }, clave === "folio" ? "N°" : clave === "tax" ? "IVA 19 %" : nombre),
        dato, porRevisar && i >= 0 && h("b", { class: "numero", "aria-hidden": "true" }, i + 1));
    };
    const papel = h("div", { class: "papel" },
      h("div", { class: "membrete" }, campo("supplier"), campo("date", { type: "date" })),
      h("div", { class: "recuadro" }, campo("rut", { placeholder: "76.123.456-0" }), h("p", {}, "Factura electrónica"), campo("folio")),
      h("div", { class: "leido" }, h("p", {}, `Así venía escrito${f.filename ? ` en ${f.filename}` : ""}${f.extraction.startsWith("OCR") ? ", leído de una imagen: compáralo con el original" : ""}`), h("pre", { tabindex: "0", "aria-label": "Texto original de la factura" }, f.source)),
      h("p", { class: "timbre" }, "Sin timbre electrónico. Documento de demostración, sin validez tributaria."),
      h("div", { class: "totales" }, campo("net", { inputmode: "numeric" }), campo("tax", { inputmode: "numeric" }), campo("total", { inputmode: "numeric" })),
      !porRevisar && h("strong", { class: `sello ${ESTADOS[f.state]}` }, f.state === "approved" ? "Aprobada" : "Rechazada"));
    const borrar = botonBorrar("Botar esta factura", "Sí, borrar", async () => {
      await api(`documents/${f.id}`, { method: "DELETE" });
      await listar(null);
      return `Borré la ${nombrar(f)}.`;
    }, `Borrar ${nombrar(f)}`);
    const notas = porRevisar
      ? h("div", { class: "notas" }, h("h2", {}, f.issues.length ? "Lo que no calza" : "Todo calza"),
        f.issues.length
          ? h("ol", { class: "observaciones" }, f.issues.map((x, i) => {
            const clave = CAMPOS.map(([c]) => c).find((c) => observa[c] === i);
            const contenido = [h("b", { class: "numero" }, i + 1), h("span", { id: `obs-${i}` }, x)];
            return h("li", {}, clave ? h("button", { type: "button", onclick: () => {
              entradas[clave].focus();
              entradas[clave].scrollIntoView({ block: "center" });
              guia.hecho("observacion");
            } }, contenido) : h("p", {}, contenido));
          }))
          : h("p", {}, "RUT, fecha, IVA y total están en orden."))
      : h("div", { class: "notas registro" });
    if (!porRevisar) return h("article", { class: "factura", id: `factura-${f.id}`, "data-estado": f.state }, papel, h("div", { class: "lado" }, registro(notas, f), borrar));

    const motivo = h("input", { id: "motivo", required: true, maxlength: "500", placeholder: "Calza con la orden de compra" });
    const consulta = h("div", { class: "consulta", hidden: true });
    const formulario = h("form", { class: "factura", id: `factura-${f.id}`, "data-estado": f.state }, papel,
      h("div", { class: "lado" }, notas,
        h("div", { class: "decision" }, h("h2", {}, "Tu decisión"),
          h("label", { for: "motivo" }, "Motivo de tu decisión"), motivo,
          h("button", { class: "aprobar", value: "approved" }, "Aprobar pago"),
          h("button", { type: "button", id: "preguntar", class: "preguntar", onclick: () => preguntar(f, consulta) }, "Preguntar al proveedor"),
          h("button", { class: "rechazar", value: "rejected" }, "Rechazar"),
          consulta),
        borrar));
    const limpio = (t) => Number(t.replace(/[^\d-]/g, ""));
    const revisarMontos = () => {
      const [neto, iva, total] = MONTOS.map((c) => limpio(entradas[c].value));
      if (neto && Math.abs(Math.round(neto * 0.19) - iva) <= 1 && neto + iva === total) guia.hecho("corregida");
    };
    for (const c of MONTOS) entradas[c].addEventListener("input", revisarMontos);
    formulario.addEventListener("submit", (e) => {
      e.preventDefault();
      const boton = e.submitter ?? formulario.querySelector(".aprobar");
      const decision = boton.getAttribute("value");
      hacer(boton, "Guardando tu decisión…", async () => {
        const campos = Object.fromEntries(Object.entries(entradas).map(([k, i]) => [k, i.value.trim() || null]));
        await api(`documents/${f.id}/review`, enviar("POST", { fields: campos, decision, reason: motivo.value }));
        await listar(f.id);
        if (decision === "approved") guia.hecho("aprobada");
        return `Factura ${ESTADOS[decision]}.`;
      });
    });
    return formulario;
  }

  /** Preguntar no cambia el estado en el servidor: la factura sigue por revisar. */
  function preguntar(f, caja) {
    const mensaje = h("textarea", { id: "mensaje-proveedor", rows: "9", value: [
      `Hola, revisamos su factura ${f.fields.folio ? `folio ${f.fields.folio}` : "sin folio legible"}${f.fields.date ? ` del ${dia(f.fields.date)}` : ""}.`,
      f.issues.length ? `Antes de pagarla necesitamos aclarar esto:\n${f.issues.map((x) => `- ${x}`).join("\n")}` : "Antes de pagarla, ¿nos confirman que corresponde a lo que pedimos?",
      f.issues.length ? "¿Nos confirman los datos correctos o nos envían el documento corregido?" : "", "Gracias."].filter(Boolean).join("\n\n") });
    caja.hidden = false;
    caja.replaceChildren(h("label", { for: "mensaje-proveedor" }, "Mensaje para el proveedor"), mensaje,
      h("button", { type: "button", onclick: (e) => hacer(e.currentTarget, "", async () => {
        try {
          await copiar(mensaje.value);
        } catch (error) {
          mensaje.select();
          throw error;
        }
        return "Mensaje copiado. Pégalo en tu correo: desde aquí no se envía nada.";
      }) }, "Copiar mensaje"),
      h("p", { class: "chico" }, "La factura queda por revisar hasta que decidas."));
    consultadas.add(f.id);
    try {
      sessionStorage.setItem("labs-consultadas", JSON.stringify([...consultadas]));
    } catch {
      /* la marca vale mientras la página esté abierta */
    }
    const ficha = pilas.querySelector('[aria-current="true"]');
    if (ficha && !ficha.querySelector("em")) ficha.append(h("em", {}, "Esperas respuesta"));
    mensaje.focus({ preventScroll: true });
    guia.hecho("pregunta");
  }

  function registro(caja, f) {
    caja.append(h("h2", {}, "Quién decidió y por qué"));
    api(`documents/${f.id}`).then(({ decisions }) => caja.append(...decisions.map((d) => h("p", {}, `${fecha(d.at)}: revisión humana, ${ESTADOS[d.decision]}. Motivo: ${d.reason}`))))
      .catch(() => caja.append(h("p", {}, "No pude cargar el registro. Vuelve a abrir la factura.")));
    return caja;
  }

  function exportarAprobadas() {
    // Un texto que parte como fórmula se neutraliza antes de abrirlo en Excel.
    const celda = (v) => {
      const t = String(v ?? "");
      return `"${(typeof v === "string" && /^\s*[=+\-@]/.test(t) ? `'${t}` : t).replaceAll('"', '""')}"`;
    };
    const filas = [CAMPOS.map((c) => c[1]), ...facturas.filter((f) => f.state === "approved").map((f) => CAMPOS.map((c) => f.fields[c[0]]))];
    descargar(new Blob(["\ufeff" + filas.map((f) => f.map(celda).join(";")).join("\r\n")], { type: "text/csv" }), "facturas-aprobadas.csv");
    guia.hecho("exportada");
  }

  vista.append(
    h("div", { class: "encabezado" }, titulo, bajada), sitioGuia,
    h("div", { class: "escritorio" },
      h("div", { class: "bandeja" },
        h("section", {}, h("h2", {}, "Llegaron hoy"), llegaron),
        pilas,
        h("section", { class: "propia" }, h("h2", {}, "Trae la tuya"),
          zonaArchivo({ id: "archivo", titulo: "Elige una factura o suéltala aquí", detalle: "PDF con texto, TXT o foto PNG/JPG, hasta 5 MB", acepta: [".pdf", ".txt", ".png", ".jpg", ".jpeg"], alElegir: (f) =>
            hacer(null, `Leyendo «${f.name}»…`, async () => {
              const d = await api(`documents/upload?filename=${encodeURIComponent(f.name)}`, { method: "POST", body: f });
              await listar(d.id);
              mesa.scrollIntoView({ block: "nearest" });
              return leida(d);
            }) }),
          h("p", { class: "chico" }, h("a", { href: "/web/ejemplos/factura-ejemplo.pdf", download: "factura-ejemplo.pdf" }, "Baja un PDF de ejemplo"), " para probar."),
          h("details", {}, h("summary", {}, "Pegar el texto"),
            h("form", { id: "pegar", onsubmit: (e) => {
              e.preventDefault();
              hacer(leer, "Leyendo la factura…", async () => {
                const d = await api("documents", enviar("POST", { text: texto.value }));
                await listar(d.id);
                return leida(d);
              });
            } }, h("label", {}, "Texto de la factura", texto), leer)),
          h("p", { class: "chico" }, "La leo con reglas fijas en este servidor y no la envío a otro servicio. Si un dato no aparece, queda en blanco."))),
      h("div", { class: "centro" }, mesa)));
  await listar();
}
