import { api, botonBorrar, cuenta, descargar, entrada, enviar, h, hacer, numero, tabla, zonaArchivo } from "./comun.js";

const FORMATOS = { "es-CL": "1.500,5", "en-US": "1,500.5" };
const OPERACIONES = { sum: "Suma", average: "Promedio", median: "Mediana", min: "Mínimo", max: "Máximo", count: "Cantidad de filas" };
let abierto = null;

export async function montar(vista) {
  const lista = h("ul", { class: "lista" });
  const resultado = h("div", { id: "resultado", tabindex: "-1" });
  const quitar = h("input", { type: "checkbox", id: "quitar" });

  const procesar = (boton, nombre, cuerpo) =>
    hacer(boton, `Procesando «${nombre}»…`, async () => {
      const datos = await api(`datasets?filename=${encodeURIComponent(nombre)}&drop_incomplete=${quitar.checked}`, { method: "POST", body: cuerpo });
      mostrar(datos);
      await listar();
      resultado.scrollIntoView({ block: "start" });
      return `Listo: ${cuenta(datos.report.output_rows, "fila limpia", "filas limpias")}.`;
    });

  async function listar() {
    const archivos = await api("datasets");
    lista.replaceChildren(...archivos.map((a) =>
      h("li", { class: "archivo" },
        h("button", { type: "button", "aria-current": a.id === abierto ? "true" : null, onclick: (e) => hacer(e.currentTarget, "Abriendo…", async () => {
          mostrar(await api(`datasets/${a.id}`));
          await listar();
        }) }, a.name),
        botonBorrar("Borrar", "Sí, borrar", async () => {
          await api(`datasets/${a.id}`, { method: "DELETE" });
          if (a.id === abierto) {
            abierto = null;
            resultado.replaceChildren();
          }
          await listar();
          return `Borré «${a.name}».`;
        }, `Borrar ${a.name}`))));
    if (!archivos.length) lista.replaceChildren(h("li", { class: "vacio" }, "Todavía no hay archivos. Sube uno o parte con las ventas de ejemplo."));
  }

  function mostrar(datos) {
    abierto = datos.id;
    const r = datos.report;
    const hallazgos = datos.findings || [];
    const cifra = (n, texto, clase) => h("div", { class: clase }, h("dt", {}, texto), h("dd", {}, numero(n)));
    const bajar = (excel) => (e) => hacer(e.currentTarget, "Preparando la descarga…", async () => {
      descargar(await api(`datasets/${datos.id}/export?excel=${excel}`, { archivo: true }), `${datos.name.replace(/\.\w+$/, "")}-limpio.csv`);
      return "Descarga lista.";
    });
    resultado.replaceChildren(
      h("section", {},
        h("h2", {}, datos.name),
        h("dl", { class: "balance" },
          cifra(r.input_rows, "filas recibidas"),
          cifra(r.duplicates_removed, "repetidas quitadas"),
          cifra(r.empty_rows_removed + r.incomplete_rows_removed, "vacías o incompletas quitadas"),
          cifra(r.output_rows, "filas limpias", "destaca")),
        h("ul", { class: "hallazgos" }, hallazgos.length ? hallazgos.map((x) => h("li", {}, x)) : h("li", { class: "bien" }, "No encontré problemas de calidad en este archivo.")),
        h("div", { class: "fila" },
          h("button", { type: "button", class: "principal", onclick: bajar(true) }, "Descargar para Excel"),
          h("button", { type: "button", onclick: bajar(false) }, "Descargar CSV estándar"))),
      r.output_rows ? consulta(datos) : h("p", { class: "vacio" }, "No quedaron filas después de limpiar. Prueba sin quitar las incompletas."),
      h("section", {},
        h("h2", {}, "Qué hay en cada columna"),
        h("div", { class: "columnas" }, datos.profile.map((c) => columna(c, r.output_rows)))),
      h("section", {},
        h("h2", {}, "Vista previa"),
        h("p", { class: "suave" }, datos.rows.length > 100 ? `Primeras 100 de ${numero(datos.rows.length)} filas.` : cuenta(datos.rows.length, "fila", "filas") + "."),
        tabla("Vista previa de los datos", datos.headers.map((nombre, i) => ({ nombre, num: datos.profile[i].numeric_count > 0 })), datos.rows.slice(0, 100).map((f) => f.map((v) => v || "–")))));
  }

  vista.append(
    entrada("DataLab", "Sube una planilla y recíbela limpia, con un informe de lo que estaba mal y respuestas en gráficos.",
      "las ventas o el inventario que llegan en planillas distintas, con filas repetidas y celdas vacías, dejan de corregirse a mano antes de cada informe."),
    h("div", { class: "dos" },
      h("div", { class: "panel" },
        h("h2", {}, "Trae tus datos"),
        zonaArchivo({ id: "archivo", titulo: "Elige un archivo o suéltalo aquí", detalle: "CSV o Excel (.xlsx) sin fórmulas · hasta 5 MB y 10.000 filas", acepta: [".csv", ".xlsx"], alElegir: (f) => procesar(null, f.name, f) }),
        h("label", { class: "check" }, quitar, "Quitar también las filas con celdas vacías"),
        h("div", { class: "fila" },
          h("button", { type: "button", id: "ejemplo", class: "principal", onclick: (e) => {
            const boton = e.currentTarget;
            return hacer(boton, "Cargando el ejemplo…", async () => {
              const r = await fetch("/web/ejemplos/ventas-ferreteria.csv");
              if (!r.ok) throw new Error("No pude cargar el ejemplo. Intenta de nuevo.");
              await procesar(boton, "ventas-ferreteria.csv", await r.blob());
              return document.getElementById("mensaje").textContent;
            });
          } }, "Usar ventas de ejemplo"),
          h("a", { class: "boton", href: "/web/ejemplos/ventas-ferreteria.csv", download: "ventas-ferreteria.csv" }, "Ver el archivo de ejemplo"))),
      h("div", { class: "panel" }, h("h2", {}, "Tus archivos"), lista)),
    resultado);
  await listar();
}

function columna(c, total) {
  const numerica = c.numeric_count > 0 && c.numeric_count >= (total - c.missing) / 2;
  const maximo = Math.max(1, ...c.frequencies.map((f) => f.count));
  const casiUnica = c.unique > 10 && maximo === 1;
  return h("article", { class: "columna" },
    h("h3", {}, c.name),
    h("p", {}, `${cuenta(c.unique, "valor distinto", "valores distintos")} · ${c.missing ? cuenta(c.missing, "vacío", "vacíos") : "sin vacíos"}`),
    numerica && h("p", { class: "num" }, `Entre ${numero(c.min)} y ${numero(c.max)} · mediana ${numero(c.median ?? c.mean)}`),
    FORMATOS[c.format] && h("p", {}, `Números leídos como ${FORMATOS[c.format]}`),
    casiUnica || numerica && c.unique > 10
      ? !numerica && h("p", {}, "Cada fila tiene un valor propio, como un identificador.")
      : barras(c.frequencies.slice(0, 5).map((f) => ({ nombre: f.value || "(vacío)", valor: f.count })), maximo));
}

function barras(filas, maximo, clase = "") {
  return h("ul", { class: `barras ${clase}` }, filas.map((f) => {
    const barra = h("i", { "aria-hidden": "true" });
    barra.style.width = `${Math.max(0, (100 * (f.valor ?? 0)) / maximo)}%`;
    return h("li", {}, h("span", { title: f.nombre }, f.nombre), h("span", { class: "num" }, numero(f.valor)), barra);
  }));
}

function consulta(datos) {
  const opcion = (valor, texto = valor) => h("option", { value: valor }, texto);
  const numericas = datos.profile.filter((c) => c.numeric_count > 0).map((c) => c.name);
  const agrupables = datos.profile.filter((c) => c.unique < Math.max(3, datos.rows.length)).map((c) => c.name);
  const operacion = h("select", { id: "q-operacion" }, Object.entries(OPERACIONES).filter(([k]) => numericas.length || k === "count").map(([k, v]) => opcion(k, v)));
  const metrica = h("select", { id: "q-metrica" }, numericas.map((x) => opcion(x)));
  const grupo = h("select", { id: "q-grupo" }, opcion("", "Todo junto"), datos.headers.map((x) => opcion(x)));
  const filtro = h("select", { id: "q-filtro" }, opcion("", "Sin filtro"), datos.headers.map((x) => opcion(x)));
  const valor = h("select", { id: "q-valor" });
  const cajaMetrica = h("label", {}, "De la columna", metrica);
  const cajaValor = h("label", { hidden: true }, "Es igual a", valor);
  const salida = h("div", { id: "respuesta", "aria-live": "polite" });
  // Parte con una pregunta útil: la última numérica por la primera categoría.
  metrica.value = numericas.at(-1) ?? "";
  grupo.value = agrupables.find((x) => !numericas.includes(x) && datos.profile.find((c) => c.name === x).unique <= 15) ?? "";
  operacion.addEventListener("change", () => (cajaMetrica.hidden = operacion.value === "count"));
  cajaMetrica.hidden = operacion.value === "count";
  filtro.addEventListener("change", () => {
    cajaValor.hidden = !filtro.value;
    const i = datos.headers.indexOf(filtro.value);
    if (i < 0) return;
    const valores = [...new Set(datos.rows.map((f) => f[i]))].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
    valor.replaceChildren(...valores.slice(0, 500).map((x) => opcion(x, x || "(vacío)")));
  });
  const calcular = (boton) => hacer(boton, "Calculando…", async () => {
    const op = operacion.value;
    const r = await api(`datasets/${datos.id}/query`, enviar("POST", {
      group_by: grupo.value || null, metric: op === "count" ? null : metrica.value, operation: op,
      equals: filtro.value ? { [filtro.value]: valor.value } : {},
    }));
    const orden = [...r.results].sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
    const fuera = op === "count" ? 0 : orden.reduce((s, x) => s + x.rows - x.numeric_values, 0);
    const negativos = orden.some((x) => x.value < 0);
    const titulo = `${OPERACIONES[op]}${op === "count" ? "" : ` de ${metrica.value}`}${grupo.value ? ` por ${grupo.value}` : ""}${filtro.value ? `, solo ${filtro.value}: ${valor.value || "(vacío)"}` : ""}`;
    const filas = orden.map((x) => ({ nombre: x.group || "(vacío)", valor: x.value }));
    salida.replaceChildren(h("div", {},
      h("h3", {}, titulo),
      h("p", { class: "suave chico" }, `Con ${cuenta(r.filtered_rows, "fila", "filas")}.${fuera ? ` ${cuenta(fuera, "no tenía un número y quedó", "no tenían un número y quedaron")} fuera del cálculo.` : ""}`),
      negativos
        ? tabla(titulo, [{ nombre: grupo.value || "Grupo" }, { nombre: OPERACIONES[op], num: true }], filas.map((x) => [x.nombre, numero(x.valor)]))
        : barras(filas.slice(0, 20), Math.max(1e-9, ...filas.map((x) => x.valor ?? 0)), "grandes"),
      !negativos && filas.length > 20 && h("p", { class: "suave" }, `Muestro los 20 mayores de ${numero(filas.length)}.`)));
    return "";
  });
  const boton = h("button", { class: "principal" }, "Calcular");
  const caja = h("section", {},
    h("h2", {}, "Pregúntale a la planilla"),
    h("form", { id: "consulta", class: "panel", onsubmit: (e) => {
      e.preventDefault();
      calcular(boton);
    } },
      h("div", { class: "frase" }, h("label", {}, "Quiero ver", operacion), cajaMetrica, h("label", {}, "Separado por", grupo), h("label", {}, "Solo donde", filtro), cajaValor, boton),
      salida));
  queueMicrotask(() => calcular(null));
  return caja;
}
