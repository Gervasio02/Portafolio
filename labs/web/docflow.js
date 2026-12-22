import { api, botonBorrar, cuenta, descargar, dia, entrada, enviar, fecha, h, hacer, pesos, rut, zonaArchivo } from "./comun.js";

const CAMPOS = [
  ["supplier", "Proveedor", { class: "ancho" }, {}],
  ["rut", "RUT", {}, { placeholder: "76.123.456-0" }],
  ["folio", "Folio", {}, {}],
  ["date", "Fecha", {}, { type: "date" }],
  ["net", "Neto", {}, { inputmode: "numeric" }],
  ["tax", "IVA", {}, { inputmode: "numeric" }],
  ["total", "Total", {}, { inputmode: "numeric" }],
];
const MONTOS = ["net", "tax", "total"];
// Palabras de cada problema que apuntan a un campo, para marcarlo en rojo.
const PISTAS = { supplier: "proveedor o", rut: "RUT", folio: "folio", date: "fecha", net: "neto o|Revisa el neto", tax: "IVA", total: "total" };
const EJEMPLOS = {
  "Factura correcta": "Proveedor: Maderas del Sur SpA\nRUT: 76.123.456-0\nFolio: 2051\nFecha: 23-11-2026\nNeto: $100.000\nIVA: $19.000\nTotal: $119.000",
  "Con el IVA mal calculado": "Proveedor: Pinturas Andinas Ltda.\nRUT: 76.987.654-5\nFolio: 388\nFecha: 18-11-2026\nNeto: $80.000\nIVA: $12.000\nTotal: $92.000",
  "Con el folio repetido": "Proveedor: Maderas del Sur SpA\nRUT: 76.123.456-0\nFolio: 2051\nFecha: 23-11-2026\nNeto: $100.000\nIVA: $19.000\nTotal: $119.000\nObservación: segundo envío",
};
const ESTADOS = { review: "por revisar", approved: "aprobada", rejected: "rechazada" };

export async function montar(vista) {
  const texto = h("textarea", { id: "texto", rows: "8", maxlength: "20000", required: true, value: EJEMPLOS["Factura correcta"], spellcheck: "false" });
  const leer = h("button", { class: "principal" }, "Leer factura");
  const lista = h("div", { id: "facturas" });
  const resumen = h("dl", { class: "balance" });
  const exportar = h("button", { type: "button", onclick: () => exportarAprobadas() }, "Descargar aprobadas para contabilidad");
  let facturas = [];

  const leida = (d) => (d.issues.length ? `Factura leída: ${cuenta(d.issues.length, "problema por revisar", "problemas por revisar")}.` : "Factura leída y sin problemas. Falta tu aprobación.");

  async function listar(enfocar) {
    facturas = await api("documents");
    const de = (estado) => facturas.filter((f) => f.state === estado);
    const cifra = (n, t, clase) => h("div", { class: clase }, h("dt", {}, t), h("dd", {}, n));
    resumen.replaceChildren(
      cifra(de("review").length, "por revisar", "destaca"),
      cifra(de("approved").length, "aprobadas"),
      cifra(de("rejected").length, "rechazadas"),
      cifra(pesos(de("approved").reduce((s, f) => s + (f.fields.total || 0), 0)), "listo para pagar"));
    exportar.hidden = !de("approved").length;
    lista.replaceChildren(...facturas.map(tarjeta));
    if (!facturas.length) lista.append(h("p", { class: "vacio" }, "No hay facturas todavía. Prueba primero la correcta y después la del folio repetido."));
    if (enfocar) document.getElementById(`factura-${enfocar}`)?.scrollIntoView({ block: "start" });
  }

  function tarjeta(f) {
    const estado = ESTADOS[f.state];
    const titulo = f.fields.folio ? `Folio ${f.fields.folio}` : "Factura sin folio";
    return h("article", { class: "panel factura", id: `factura-${f.id}`, "data-estado": f.state },
      h("div", { class: "hoja" },
        h("small", {}, f.filename || "Texto pegado", " · ", f.extraction.split(";")[0]),
        h("pre", { tabindex: "0", "aria-label": "Texto original de la factura" }, f.source),
        f.state !== "review" && h("span", { class: `sello ${estado}` }, estado[0].toUpperCase() + estado.slice(1))),
      h("div", { class: "ficha" },
        h("div", { class: "fila" },
          h("h3", {}, `${titulo}, ${estado}`),
          botonBorrar("Borrar", "Sí, borrar", async () => {
            await api(`documents/${f.id}`, { method: "DELETE" });
            await listar();
            return `Borré ${titulo[0].toLowerCase()}${titulo.slice(1)}.`;
          }, `Borrar ${titulo}`)),
        h("ul", { class: "hallazgos" }, f.issues.length ? f.issues.map((x) => h("li", {}, x)) : h("li", { class: "bien" }, "RUT, fecha, IVA y total están en orden.")),
        f.state === "review" ? revision(f) : decidida(f)));
  }

  function revision(f) {
    const entradas = {};
    const problemas = f.issues.join(" ");
    const motivo = h("input", { id: `motivo-${f.id}`, required: true, maxlength: "500", placeholder: "Por ejemplo: calza con la orden de compra" });
    const formulario = h("form", {},
      h("div", { class: "campos" },
        CAMPOS.map(([clave, nombre, caja, extra]) => {
          const v = f.fields[clave];
          entradas[clave] = h("input", {
            ...extra, value: v === null ? "" : MONTOS.includes(clave) ? pesos(v) : clave === "rut" ? rut(v) : v, maxlength: "200",
            "aria-invalid": new RegExp(PISTAS[clave]).test(problemas) ? "true" : null,
          });
          return h("label", caja, nombre, entradas[clave]);
        }),
        h("label", { class: "ancho" }, "Motivo de tu decisión", motivo)),
      h("div", { class: "fila" },
        h("button", { class: "principal", value: "approved" }, "Aprobar"),
        h("button", { value: "rejected" }, "Rechazar")));
    formulario.addEventListener("submit", (e) => {
      e.preventDefault();
      const boton = e.submitter ?? formulario.querySelector(".principal");
      const decision = boton.getAttribute("value");
      hacer(boton, "Guardando tu decisión…", async () => {
        const campos = Object.fromEntries(Object.entries(entradas).map(([k, i]) => [k, i.value.trim() || null]));
        await api(`documents/${f.id}/review`, enviar("POST", { fields: campos, decision, reason: motivo.value }));
        await listar(f.id);
        return `Factura ${ESTADOS[decision]}.`;
      });
    });
    return formulario;
  }

  function decidida(f) {
    const registro = h("details", {}, h("summary", {}, "Quién decidió, cuándo y por qué"));
    registro.addEventListener("toggle", () => {
      if (!registro.open || registro.children.length > 1) return;
      hacer(null, "", async () => {
        const { decisions } = await api(`documents/${f.id}`);
        registro.append(...decisions.map((d) => h("p", {}, `${fecha(d.at)}: revisión humana, ${ESTADOS[d.decision]}. Motivo: ${d.reason}`)));
      });
    });
    return h("div", {},
      h("dl", { class: "datos" }, CAMPOS.map(([clave, nombre]) =>
        h("div", {}, h("dt", {}, nombre), h("dd", {}, MONTOS.includes(clave) ? pesos(f.fields[clave]) : clave === "date" ? dia(f.fields.date) : clave === "rut" ? rut(f.fields.rut) : f.fields[clave] ?? "–")))),
      registro);
  }

  function exportarAprobadas() {
    // Un texto que parte como fórmula se neutraliza antes de abrirlo en Excel.
    const celda = (v) => {
      const t = String(v ?? "");
      return `"${(typeof v === "string" && /^\s*[=+\-@]/.test(t) ? `'${t}` : t).replaceAll('"', '""')}"`;
    };
    const filas = [CAMPOS.map((c) => c[1]), ...facturas.filter((f) => f.state === "approved").map((f) => CAMPOS.map((c) => f.fields[c[0]]))];
    descargar(new Blob(["\ufeff" + filas.map((f) => f.map(celda).join(";")).join("\r\n")], { type: "text/csv" }), "facturas-aprobadas.csv");
  }

  vista.append(
    entrada("DocFlow", "Lee una factura, revisa los números por ti y te deja a ti la decisión de aprobarla.",
      "quien paga proveedores deja de copiar datos a mano y se entera a tiempo de un IVA mal calculado o de una factura que ya se pagó."),
    h("div", { class: "dos" },
      h("div", { class: "panel" },
        h("h2", {}, "Sube un documento"),
        zonaArchivo({ id: "archivo", titulo: "Elige una factura o suéltala aquí", detalle: "PDF con texto, TXT o foto PNG/JPG · hasta 5 MB", acepta: [".pdf", ".txt", ".png", ".jpg", ".jpeg"], alElegir: (f) =>
          hacer(null, `Leyendo «${f.name}»…`, async () => {
            const d = await api(`documents/upload?filename=${encodeURIComponent(f.name)}`, { method: "POST", body: f });
            await listar(d.id);
            return leida(d);
          }) }),
        h("p", {}, h("a", { href: "/web/ejemplos/factura-ejemplo.pdf", download: "factura-ejemplo.pdf" }, "Descarga una factura PDF de ejemplo"), " para probar."),
        h("p", { class: "suave chico" }, "La lectura usa reglas fijas dentro de este servidor: tu documento no se envía a otro servicio. Si un dato no aparece, queda en blanco en vez de inventarse.")),
      h("form", { id: "pegar", class: "panel", onsubmit: (e) => {
        e.preventDefault();
        hacer(leer, "Leyendo la factura…", async () => {
          const d = await api("documents", enviar("POST", { text: texto.value }));
          await listar(d.id);
          return leida(d);
        });
      } },
        h("h2", {}, "O prueba con un ejemplo"),
        h("div", { class: "ejemplos" }, Object.entries(EJEMPLOS).map(([nombre, contenido]) =>
          h("button", { type: "button", onclick: () => {
            texto.value = contenido;
            texto.focus();
          } }, nombre))),
        h("label", {}, "Texto de la factura", texto), h("p", {}, leer))),
    h("section", {}, h("h2", {}, "Facturas"), resumen, exportar, lista));
  await listar();
}
