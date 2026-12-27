// Piezas compartidas por los laboratorios: nodos, sesión, peticiones y avisos.

export const $ = (id) => document.getElementById(id);

/** Crea un nodo: h("p", { class: "x" }, "texto", otroNodo). Nunca usa HTML. */
export function h(etiqueta, atributos = {}, ...hijos) {
  const nodo = document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(atributos || {})) {
    if (valor === null || valor === undefined || valor === false) continue;
    if (clave.startsWith("on")) nodo.addEventListener(clave.slice(2), valor);
    else if (["value", "checked", "disabled", "required", "selected"].includes(clave)) nodo[clave] = valor;
    else nodo.setAttribute(clave, valor === true ? "" : valor);
  }
  nodo.append(...hijos.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return nodo;
}

const enteros = new Intl.NumberFormat("es-CL");
const decimales = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 2 });
export const numero = (n) => (n === null || n === undefined ? "–" : (Number.isInteger(n) ? enteros : decimales).format(n));
export const pesos = (n) => (typeof n === "number" ? `$${enteros.format(n)}` : "–");
export const cuenta = (n, uno, muchos) => `${numero(n)} ${n === 1 ? uno : muchos}`;
/** 2026-11-23 → 23-11-2026 (sin pasar por la zona horaria). */
export const dia = (iso) => (/^\d{4}-\d\d-\d\d$/.test(iso || "") ? iso.split("-").reverse().join("-") : iso || "–");
export const rut = (r) => (/^\d{7,8}-[\dK]$/.test(r || "") ? r.replace(/\B(?=(\d{3})+-)/g, ".") : r || "–");
export const fecha = (iso) => new Date(iso).toLocaleString("es-CL", { dateStyle: "medium", timeStyle: "short" });
export const milisegundos = (ms) => (ms === null || ms === undefined ? "–" : ms >= 1000 ? `${decimales.format(ms / 1000)} s` : `${Math.round(ms)} ms`);

export function tabla(titulo, columnas, filas) {
  const clase = (i) => (columnas[i].num ? "num" : null);
  return h("div", { class: "tabla", tabindex: "0", role: "region", "aria-label": titulo },
    h("table", {},
      h("thead", {}, h("tr", {}, columnas.map((c, i) => h("th", { scope: "col", class: clase(i) }, c.nombre)))),
      h("tbody", {}, filas.map((fila) => h("tr", {}, fila.map((v, i) => h("td", { class: clase(i) }, v ?? "–")))))));
}

let reloj;
export function avisar(texto, error = false) {
  const caja = $("mensaje");
  clearTimeout(reloj);
  caja.className = error ? "error" : "";
  caja.textContent = texto;
  // Los errores se quedan hasta la siguiente acción: hay que alcanzar a leerlos.
  if (texto && !error) reloj = setTimeout(() => (caja.textContent = ""), 6000);
}

/* ---------- Sesión de prueba ---------- */
const guardar = (token) => {
  try {
    if (token) sessionStorage.setItem("labs-access", token);
    else sessionStorage.removeItem("labs-access");
  } catch {
    /* sin almacenamiento: la sesión dura lo que dure la página */
  }
  memoria = token;
};
let memoria = null;
const token = () => {
  try {
    return memoria || sessionStorage.getItem("labs-access");
  } catch {
    return memoria;
  }
};
export const olvidarSesion = () => guardar(null);
export const usarClave = (clave) => guardar(clave);

let pidiendo = null;
function sesionNueva() {
  pidiendo ??= fetch("/api/guest", { method: "POST" })
    .then(async (r) => {
      const datos = await r.json().catch(() => ({}));
      if (r.ok) guardar(datos.token);
      return r.ok || r.status === 404 ? { ok: r.ok } : { ok: false, detalle: datos.detail };
    })
    .finally(() => (pidiendo = null));
  return pidiendo;
}

/** Llama a la API. Si no hay sesión, pide una temporal y repite una vez. */
export async function api(ruta, opciones = {}, repetir = true, intentos = 3) {
  let respuesta;
  const clave = token();
  try {
    respuesta = await fetch(`/api/${ruta}`, {
      ...opciones,
      headers: { ...(clave ? { Authorization: `Bearer ${clave}` } : {}), ...opciones.headers },
    });
  } catch {
    throw new Error("No hay conexión con el servidor. Revisa tu internet y vuelve a intentarlo.");
  }
  if (respuesta.status === 401 && repetir) {
    guardar(null);
    const sesion = await sesionNueva();
    if (sesion.ok) return api(ruta, opciones, false, intentos);
    if (sesion.detalle) throw new Error(sesion.detalle);
  }
  // Ocupado: el servidor no alcanzó a empezar, así que se puede repetir.
  const pausa = Number(respuesta.headers.get("Retry-After"));
  if (respuesta.status === 503 && pausa > 0 && intentos > 0) {
    avisar("Hay otra persona usando esto. Espero mi turno y sigo…");
    await new Promise((listo) => setTimeout(listo, Math.min(pausa, 10) * 1000));
    return api(ruta, opciones, repetir, intentos - 1);
  }
  if (respuesta.ok && opciones.archivo) return respuesta.blob();
  const datos = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) {
    throw Object.assign(new Error(datos.detail || `El servidor respondió con un error (${respuesta.status}). Intenta de nuevo.`), { estado: respuesta.status });
  }
  return datos;
}
export const enviar = (metodo, datos) => ({
  method: metodo,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(datos),
});

/** Ejecuta una acción con su botón bloqueado y muestra el resultado o el error. */
export async function hacer(boton, espera, accion) {
  const texto = boton?.textContent;
  if (boton) {
    boton.disabled = true;
    boton.setAttribute("aria-busy", "true");
  }
  avisar(espera);
  clearTimeout(reloj);
  try {
    avisar((await accion()) || "");
  } catch (error) {
    avisar(error.message, true);
  } finally {
    if (boton) {
      boton.disabled = false;
      boton.removeAttribute("aria-busy");
      if (boton.textContent !== texto) boton.textContent = texto;
    }
  }
}

/** Botón que pide confirmación en su mismo lugar antes de borrar. */
export function botonBorrar(texto, confirmar, accion, etiqueta) {
  const boton = h("button", { type: "button", class: "peligro", "aria-label": etiqueta }, texto);
  let vuelta;
  const soltar = () => {
    clearTimeout(vuelta);
    delete boton.dataset.seguro;
    boton.textContent = texto;
    if (etiqueta) boton.setAttribute("aria-label", etiqueta);
  };
  boton.addEventListener("click", () => {
    if (!("seguro" in boton.dataset)) {
      boton.dataset.seguro = "";
      boton.textContent = confirmar;
      boton.removeAttribute("aria-label");
      vuelta = setTimeout(soltar, 5000);
      return;
    }
    soltar();
    hacer(boton, "Borrando…", accion);
  });
  return boton;
}

export function descargar(blob, nombre) {
  const url = URL.createObjectURL(blob);
  h("a", { href: url, download: nombre }).click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Zona para elegir o soltar un archivo; avisa con el archivo ya validado. */
export function zonaArchivo({ id, titulo, detalle, acepta, alElegir }) {
  const nombre = h("strong", {}, titulo);
  const input = h("input", { type: "file", id, accept: acepta.join(",") });
  const zona = h("label", { class: "soltar", for: id }, nombre, h("span", { class: "chico" }, detalle), input);
  const recibir = (archivo) => {
    if (!archivo) return;
    const extension = `.${archivo.name.split(".").pop().toLowerCase()}`;
    let problema = "";
    if (!acepta.includes(extension)) problema = `«${archivo.name}» no sirve aquí. Formatos admitidos: ${acepta.join(", ")}.`;
    else if (!archivo.size) problema = `«${archivo.name}» está vacío.`;
    else if (archivo.size > 5 * 1024 * 1024) problema = `«${archivo.name}» pesa ${numero(archivo.size / 1048576)} MB y el máximo es 5 MB.`;
    input.value = "";
    if (problema) avisar(problema, true);
    else alElegir(archivo);
  };
  input.addEventListener("change", () => recibir(input.files[0]));
  zona.addEventListener("dragover", (e) => {
    e.preventDefault();
    zona.classList.add("encima");
  });
  zona.addEventListener("dragleave", () => zona.classList.remove("encima"));
  zona.addEventListener("drop", (e) => {
    e.preventDefault();
    zona.classList.remove("encima");
    recibir(e.dataTransfer.files[0]);
  });
  return zona;
}

/** Copia un texto; si el navegador no deja, lo dice para copiarlo a mano. */
export async function copiar(texto) {
  try {
    await navigator.clipboard.writeText(texto);
  } catch {
    throw new Error("El navegador no me dejó copiar. Selecciona el texto y cópialo a mano.");
  }
}
