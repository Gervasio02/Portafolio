// DataLab: la planilla que llegó y la planilla limpia, lado a lado.
import { api, botonBorrar, cuenta, descargar, enviar, h, hacer, numero, tabla, zonaArchivo } from "./comun.js";
import { contar, cotejar, letra, QUITADAS, TIPOS } from "./cotejo.js";
import { crearGuia } from "./guia.js";

const EJEMPLO = "ventas-ferreteria.csv";
const OPERACIONES = { sum: "Suma", average: "Promedio", median: "Mediana", min: "Mínimo", max: "Máximo", count: "Cantidad de filas" };
const TANDA = 100;
let abierto = null;

export async function montar(vista) {
  const titulo = h("h1", {}, "Trae la planilla que te mandaron");
  const bajada = h("p", { class: "bajada" });
  const sitioGuia = h("div");
  const lista = h("ul", { class: "adjuntos", id: "archivos" });
  const resultado = h("div", { id: "resultado", tabindex: "-1" });
  const quitar = h("input", { type: "checkbox", id: "quitar" });
  const traer = h("details", { class: "traer", open: true });

  const guia = crearGuia({
    clave: "datalab",
    nombre: "Guía de DataLab",
    sitio: sitioGuia,
    vacio: () => !abierto,
    oferta: { titulo: "¿Primera vez? Hazlo con un pedido de verdad", texto: "Administración necesita saber qué sucursal vendió más, y la planilla llegó con errores. Son cinco pasos con el archivo de ejemplo." },
    final: "La planilla quedó lista para responder el correo, y sabes qué preguntarle a quien la mandó.",
    pasos: [
      { titulo: "Abre el adjunto", hacer: "Presiona «Abrir ventas-ferreteria.csv».", porque: "Es la planilla tal como la mandaron las sucursales: nadie la ha revisado.", al: "cargada", ancla: "#ejemplo", junto: ".traer" },
      { titulo: "Pregunta por una celda pintada", hacer: "Presiona cualquier celda de color. La explicación aparece en la barra, sobre las hojas.", porque: "Antes de usar un total hay que saber qué se quitó y qué quedó dudoso.", al: "explicada", ancla: ".hojas .celda", junto: ".mesa-hojas", falta: "Este archivo no tiene celdas pintadas. Abre el de ejemplo para seguir." },
      { titulo: "Mira solo las filas repetidas", hacer: "Presiona «Filas repetidas» en la fila de colores.", porque: "Son las más caras: cada una suma otra vez una venta que ya estaba.", al: "filtrada", ancla: '[data-tipo="repetida"]', junto: ".mesa-hojas", falta: "Este archivo no tiene filas repetidas. Abre el de ejemplo o salta el paso." },
      { titulo: "Responde la pregunta del correo", hacer: "Presiona «¿Qué sucursal suma más total?».", porque: "La respuesta sale de las filas limpias, no de las que llegaron.", al: "preguntada", ancla: "#sugeridas button", junto: "#preguntas", falta: "Este archivo no tiene una columna para agrupar. Abre el de ejemplo." },
      { titulo: "Llévate la planilla limpia", hacer: "Presiona «Descargar para Excel».", porque: "Se abre con las tildes y las columnas en su lugar, lista para reenviarla.", al: "descargada", ancla: "#descargar", junto: "#llevar" },
    ],
  });

  const procesar = (boton, nombre, cuerpo) =>
    hacer(boton, `Revisando «${nombre}»…`, async () => {
      const datos = await api(`datasets?filename=${encodeURIComponent(nombre)}&drop_incomplete=${quitar.checked}`, { method: "POST", body: cuerpo });
      mostrar(datos);
      await listar();
      titulo.scrollIntoView({ block: "start" });
      if (nombre === EJEMPLO) guia.hecho("cargada");
      traer.open = false;
      return `Listo: ${cuenta(datos.report.output_rows, "fila limpia", "filas limpias")}.`;
    });

  async function listar() {
    const archivos = await api("datasets");
    lista.hidden = !archivos.length;
    lista.replaceChildren(...archivos.map((a) =>
      h("li", { class: "archivo" },
        h("button", { type: "button", "aria-current": a.id === abierto ? "true" : null, onclick: (e) => hacer(e.currentTarget, "Abriendo…", async () => {
          mostrar(await api(`datasets/${a.id}`));
          await listar();
        }) }, a.name),
        botonBorrar("Borrar", "Sí, borrar", async () => {
          await api(`datasets/${a.id}`, { method: "DELETE" });
          if (a.id === abierto) sinPlanilla();
          await listar();
          return `Borré «${a.name}».`;
        }, `Borrar ${a.name}`))));
    return archivos;
  }

  function sinPlanilla() {
    abierto = null;
    titulo.textContent = "Trae la planilla que te mandaron";
    bajada.textContent = "La reviso fila por fila y te la muestro dos veces: como llegó y como queda. Cada cambio va pintado y explicado.";
    traer.open = true;
    resultado.replaceChildren();
    guia.colocar();
  }

  function mostrar(datos) {
    abierto = datos.id;
    const r = datos.report;
    const quitadas = r.input_rows - r.output_rows;
    titulo.textContent = quitadas ? `De ${cuenta(r.input_rows, "fila", "filas")} quedan ${numero(r.output_rows)}` : `Están las ${numero(r.output_rows)} filas`;
    bajada.textContent = `${datos.name}. ${quitadas ? "Lo que se quitó y lo que falta confirmar está pintado abajo." : "No había filas repetidas ni vacías."}`;
    traer.open = false;
    const bajar = (excel) => (e) => hacer(e.currentTarget, "Preparando la descarga…", async () => {
      descargar(await api(`datasets/${datos.id}/export?excel=${excel}`, { archivo: true }), `${datos.name.replace(/\.\w+$/, "")}-limpio.csv`);
      if (excel) guia.hecho("descargada");
      return "Descarga lista.";
    });
    resultado.replaceChildren(
      hojas(datos, guia),
      r.output_rows ? consulta(datos, guia) : h("p", { class: "vacio" }, "No quedaron filas después de limpiar. Vuelve a traer la planilla sin quitar las incompletas."),
      h("section", { id: "llevar" },
        h("h2", {}, "Para responder el correo"),
        h("ul", { class: "hallazgos" }, datos.findings?.length ? datos.findings.map((x) => h("li", {}, x)) : h("li", { class: "bien" }, "No encontré problemas de calidad en este archivo.")),
        h("div", { class: "fila" },
          h("button", { type: "button", id: "descargar", class: "principal", onclick: bajar(true) }, "Descargar para Excel"),
          h("button", { type: "button", onclick: bajar(false) }, "Descargar CSV estándar"))),
      h("details", { class: "columnas" }, h("summary", {}, "Ver qué trae cada columna"),
        tabla("Resumen por columna", [{ nombre: "Columna" }, { nombre: "Valores distintos", num: true }, { nombre: "Vacíos", num: true }, { nombre: "Menor", num: true }, { nombre: "Mediana", num: true }, { nombre: "Mayor", num: true }, { nombre: "Lo que más se repite" }],
          datos.profile.map((c) => [c.name, numero(c.unique), numero(c.missing), numero(c.min), numero(c.median), numero(c.max),
            c.frequencies[0]?.count > 1 ? c.frequencies.slice(0, 3).map((f) => `${f.value || "(vacío)"} (${numero(f.count)})`).join(", ") : "Nada se repite"]))));
    guia.colocar();
  }

  traer.append(
    h("summary", {}, "Traer otra planilla"),
    h("div", { class: "llegada" },
      h("article", { class: "correo" },
        h("dl", {},
          h("div", {}, h("dt", {}, "De"), h("dd", {}, "Sucursales")),
          h("div", {}, h("dt", {}, "Asunto"), h("dd", {}, "RE: RE: ventas septiembre a noviembre"))),
        h("p", {}, "Va la planilla con las ventas de las cuatro sucursales. Creo que algunas quedaron dos veces. ¿Nos dices cuál vendió más?"),
        h("div", { class: "fila" },
          h("button", { type: "button", id: "ejemplo", class: "principal", onclick: (e) => {
            const boton = e.currentTarget;
            return hacer(boton, "Abriendo el adjunto…", async () => {
              const r = await fetch(`/web/ejemplos/${EJEMPLO}`);
              if (!r.ok) throw new Error("No pude abrir el ejemplo. Intenta de nuevo.");
              await procesar(boton, EJEMPLO, await r.blob());
              const mensaje = document.getElementById("mensaje");
              if (mensaje.className === "error") throw new Error(mensaje.textContent);
              return mensaje.textContent;
            });
          } }, `Abrir ${EJEMPLO}`),
          h("a", { class: "suelto", href: `/web/ejemplos/${EJEMPLO}`, download: EJEMPLO }, "Guardar el adjunto"))),
      h("div", { class: "propia" },
        h("h2", {}, "O trae la tuya"),
        zonaArchivo({ id: "archivo", titulo: "Elige un archivo o suéltalo aquí", detalle: "CSV o Excel (.xlsx) sin fórmulas, hasta 5 MB y 10.000 filas", acepta: [".csv", ".xlsx"], alElegir: (f) => procesar(null, f.name, f) }),
        h("label", { class: "check" }, quitar, "Quitar también las filas con celdas vacías"))));
  vista.append(h("div", { class: "encabezado" }, titulo, bajada), sitioGuia, traer, lista, resultado);
  const archivos = await listar();
  // Quien vuelve encuentra abierta su última planilla.
  if (archivos.length) {
    mostrar(await api(`datasets/${archivos[0].id}`));
    await listar();
  } else sinPlanilla();
}

/** Las dos hojas, con la barra que explica la celda elegida. */
function hojas(datos, guia) {
  const filas = cotejar(datos);
  const cuentas = contar(filas);
  const conAlgo = filas.filter((f) => f.quitada || Object.keys(f.marcas).length);
  const numericas = datos.profile.map((c) => c.numeric_count > 0 && c.numeric_count >= (datos.rows.length - c.missing) / 2);
  const filtros = [
    ["cambios", "Todo lo pintado", conAlgo.length, conAlgo],
    ...Object.keys(TIPOS).filter((t) => cuentas[t]).map((t) => [t, TIPOS[t][0], cuentas[t], filas.filter((f) => f.quitada === t || Object.values(f.marcas).some(([x]) => x === t))]),
    ["todas", "Planilla completa", filas.length, filas],
  ].filter(([, , n]) => n);
  let actual = filtros[0][0];
  let cuantas = TANDA;
  const nombreCelda = h("output", { class: "nombre-celda" }, "A1");
  const dice = h("p", { class: "dice", "aria-live": "polite" });
  const cuerpos = { llego: h("tbody"), queda: h("tbody") };
  const mas = h("button", { type: "button", onclick: () => {
    cuantas += TANDA;
    pintar();
  } });

  const explicar = (boton, donde, texto) => {
    nombreCelda.textContent = donde;
    dice.textContent = texto;
    par.querySelectorAll(".elegida").forEach((x) => x.classList.remove("elegida"));
    boton.closest("td, th").classList.add("elegida");
    guia.hecho("explicada");
  };
  const celda = (contenido, donde, texto) => {
    const b = h("button", { type: "button", class: "celda", "aria-label": `Celda ${donde}: ${contenido || "vacía"}. Ver explicación` }, contenido || "vacía");
    b.addEventListener("click", () => explicar(b, donde, texto));
    return b;
  };
  const td = (f, valor, k, lado) => {
    const marca = f.marcas[k];
    const donde = `${letra(k)}${lado === "llego" ? f.n : f.nSalida}`;
    // En la hoja limpia, los espacios ya no están: solo queda el rastro.
    return h("td", { class: [numericas[k] && "num", marca && `m-${marca[0]}`].filter(Boolean).join(" ") || null, title: valor.length > 18 ? valor : null },
      marca ? celda(lado === "llego" && marca[0] === "espacios" ? valor.replace(/^\s+|\s+$/g, (s) => "␣".repeat(s.length)) : valor, donde, marca[1]) : valor);
  };
  function pintar() {
    const [, , , elegidas] = filtros.find(([id]) => id === actual);
    const visibles = elegidas.slice(0, cuantas);
    cuerpos.llego.replaceChildren(...visibles.map((f) => h("tr", { class: f.quitada ? `f-${f.quitada}` : null },
      h("th", { scope: "row" }, f.quitada ? celda(String(f.n), `Fila ${f.n}`, f.motivo) : String(f.n)),
      f.celdas.map((v, k) => (f.quitada ? h("td", { class: numericas[k] ? "num" : null }, v) : td(f, v, k, "llego"))))));
    cuerpos.queda.replaceChildren(...visibles.map((f) => f.quitada
      ? h("tr", { class: "hueco-fila" }, h("th", { scope: "row" }, ""), h("td", { colspan: String(datos.headers.length) }, f.quitada === "repetida" ? `Quitada, repetía la fila ${f.igual}` : f.quitada === "vacia" ? "Quitada, venía vacía" : "Quitada, le faltaban datos"))
      : h("tr", {}, h("th", { scope: "row" }, String(f.nSalida)), f.salida.map((v, k) => td(f, v, k, "queda")))));
    mas.hidden = elegidas.length <= visibles.length;
    mas.textContent = `Mostrar más filas (van ${numero(visibles.length)} de ${numero(elegidas.length)})`;
    for (const b of leyenda.children) b.setAttribute("aria-pressed", String(b.dataset.tipo === actual));
  }
  const leyenda = h("div", { class: "leyenda", role: "group", "aria-label": "Qué filas mostrar" }, filtros.map(([id, texto, n]) =>
    h("button", { type: "button", "data-tipo": id, onclick: () => {
      actual = id;
      cuantas = TANDA;
      pintar();
      if (TIPOS[id]) {
        nombreCelda.textContent = "Filtro";
        dice.textContent = `${cuenta(n, TIPOS[id][1], TIPOS[id][2])}. ${QUITADAS.includes(id) ? "Ya no están en la hoja limpia." : id === "espacios" ? "Ya están corregidas en la hoja limpia." : "Siguen igual en la hoja limpia: conviene confirmarlo con quien mandó la planilla."}`;
      }
      if (id === "repetida") guia.hecho("filtrada");
    } }, texto, h("b", {}, numero(n)))));

  const hoja = (id, nombre, cuerpo) => {
    const caja = h("div", { class: "rejilla", tabindex: "0", role: "region", "aria-label": nombre },
      h("table", {}, h("thead", {},
        h("tr", { "aria-hidden": "true", class: "letras" }, h("th", {}, ""), datos.headers.map((_, i) => h("th", {}, letra(i)))),
        h("tr", {}, h("th", { scope: "col" }, h("span", { class: "solo-lector" }, "Fila")), datos.headers.map((x, i) => h("th", { scope: "col", class: numericas[i] ? "num" : null }, x)))), cuerpo));
    return h("div", { class: "hoja-calculo", "data-hoja": id }, h("h3", {}, nombre), caja);
  };
  const llego = hoja("llego", "Planilla como llegó", cuerpos.llego);
  const queda = hoja("queda", "Planilla como queda", cuerpos.queda);
  const [a, b] = [llego.lastChild, queda.lastChild];
  // Las dos hojas se mueven juntas: la misma fila queda siempre enfrente.
  for (const [x, y] of [[a, b], [b, a]]) x.addEventListener("scroll", () => {
    if (y.scrollTop !== x.scrollTop) y.scrollTop = x.scrollTop;
    if (y.scrollLeft !== x.scrollLeft) y.scrollLeft = x.scrollLeft;
  });
  const par = h("div", { class: "hojas", "data-frente": "llego" }, llego, queda);
  const pestanas = h("div", { class: "pestanas", role: "group", "aria-label": "Hoja a la vista" }, [["llego", "Como llegó"], ["queda", "Como queda"]].map(([id, texto]) =>
    h("button", { type: "button", "aria-pressed": String(id === "llego"), onclick: (e) => {
      par.dataset.frente = id;
      for (const p of pestanas.children) p.setAttribute("aria-pressed", String(p === e.currentTarget));
    } }, texto)));
  dice.textContent = conAlgo.length ? "Presiona una celda pintada y aquí digo qué tenía y qué hice." : "Esta planilla venía en orden: no hay celdas pintadas.";
  pintar();
  return h("section", { class: "mesa-hojas" },
    h("h2", { class: "solo-lector" }, "Comparación de la planilla"),
    leyenda,
    h("div", { class: "barra-celda" }, nombreCelda, dice),
    pestanas, par, mas);
}

function barras(filas, maximo) {
  return h("ul", { class: "barras" }, filas.map((f, i) => {
    const barra = h("i", { "aria-hidden": "true" });
    barra.style.width = `${Math.max(0, (100 * (f.valor ?? 0)) / maximo)}%`;
    return h("li", { class: i === 0 ? "mayor" : null }, h("span", {}, f.nombre), h("span", { class: "riel" }, barra), h("span", { class: "num" }, numero(f.valor)));
  }));
}

function consulta(datos, guia) {
  const opcion = (valor, texto = valor) => h("option", { value: valor }, texto);
  const numericas = datos.profile.filter((c) => c.numeric_count > 0).map((c) => c.name);
  const grupos = datos.profile.filter((c) => c.unique > 1 && c.unique <= 15 && c.unique < Math.max(3, datos.rows.length) && !numericas.includes(c.name)).map((c) => c.name);
  const operacion = h("select", { id: "q-operacion" }, Object.entries(OPERACIONES).filter(([k]) => numericas.length || k === "count").map(([k, v]) => opcion(k, v)));
  const metrica = h("select", { id: "q-metrica" }, numericas.map((x) => opcion(x)));
  const grupo = h("select", { id: "q-grupo" }, opcion("", "Todo junto"), datos.headers.map((x) => opcion(x)));
  const filtro = h("select", { id: "q-filtro" }, opcion("", "Todas las filas"), datos.headers.map((x) => opcion(x)));
  const valor = h("select", { id: "q-valor" });
  const cajaMetrica = h("label", {}, "de la columna", metrica);
  const cajaValor = h("label", { hidden: true }, "sea", valor);
  const salida = h("div", { id: "respuesta", "aria-live": "polite" });
  // Parte con una pregunta útil: la última numérica por la primera categoría.
  metrica.value = numericas.at(-1) ?? "";
  grupo.value = grupos[0] ?? "";
  const ajustar = () => (cajaMetrica.hidden = operacion.value === "count");
  operacion.addEventListener("change", ajustar);
  ajustar();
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
    const pregunta = `${OPERACIONES[op]}${op === "count" ? "" : ` de ${metrica.value}`}${grupo.value ? ` por ${grupo.value}` : ""}${filtro.value ? `, solo ${filtro.value}: ${valor.value || "(vacío)"}` : ""}`;
    const filas = orden.map((x) => ({ nombre: x.group || (grupo.value ? "(vacío)" : "Todo junto"), valor: x.value }));
    const primero = filas[0];
    const todo = filas.reduce((s, x) => s + (x.valor ?? 0), 0);
    const parte = (op === "sum" || op === "count") && !negativos && filas.length > 1 && todo > 0 ? `, ${numero(Math.round((100 * primero.valor) / todo))} % del total` : "";
    const empate = filas.length > 1 && filas[1].valor === primero.valor;
    salida.replaceChildren(h("div", {},
      h("h3", {}, !primero || primero.valor === null ? "No hay números para responder eso" : empate ? `Hay empate en ${numero(primero.valor)}` : `${primero.nombre}: ${numero(primero.valor)}${parte}`),
      h("p", { class: "pregunta-hecha" }, `${pregunta}. Con ${cuenta(r.filtered_rows, "fila limpia", "filas limpias")}.${fuera ? ` ${cuenta(fuera, "no tenía un número y quedó", "no tenían un número y quedaron")} fuera del cálculo.` : ""}`),
      negativos
        ? tabla(pregunta, [{ nombre: grupo.value || "Grupo" }, { nombre: OPERACIONES[op], num: true }], filas.map((x) => [x.nombre, numero(x.valor)]))
        : filas.length > 1 && barras(filas.slice(0, 20), Math.max(1e-9, ...filas.map((x) => x.valor ?? 0))),
      !negativos && filas.length > 20 && h("p", {}, `Muestro los 20 mayores de ${numero(filas.length)}.`)));
    return "";
  });
  const medida = numericas.at(-1);
  const sugeridas = medida ? grupos.slice(0, 3).map((g) => h("button", { type: "button", onclick: async (e) => {
    operacion.value = "sum";
    metrica.value = medida;
    grupo.value = g;
    filtro.value = "";
    cajaValor.hidden = true;
    ajustar();
    await calcular(e.currentTarget);
    guia.hecho("preguntada");
  } }, `¿Qué ${g} suma más ${medida}?`)) : [];
  const boton = h("button", { class: "principal" }, "Calcular");
  queueMicrotask(() => calcular(null));
  return h("section", { id: "preguntas" },
    h("h2", {}, "Pregúntale a la planilla limpia"),
    sugeridas.length ? h("div", { class: "fila", id: "sugeridas" }, sugeridas) : "",
    salida,
    h("details", { class: "otra-pregunta" }, h("summary", {}, "Armar otra pregunta"),
      h("form", { id: "consulta", onsubmit: (e) => {
        e.preventDefault();
        calcular(boton);
      } }, h("label", {}, "Quiero ver", operacion), cajaMetrica, h("label", {}, "separado por", grupo), h("label", {}, "solo donde", filtro), cajaValor, boton)));
}
