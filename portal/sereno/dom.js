const SVG = "http://www.w3.org/2000/svg";

const segura = (href) => {
  if (href.startsWith("#") || /^\/(?![/\\])/.test(href)) return href;
  try {
    const url = new URL(href);
    return url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "localhost") ? href : null;
  } catch {
    return null;
  }
};

function armar(nodo, atributos, hijos) {
  for (const [nombre, valor] of Object.entries(atributos ?? {})) {
    if (valor === null || valor === undefined || valor === false) continue;
    if (nombre.startsWith("on")) nodo.addEventListener(nombre.slice(2), valor);
    else if (nombre === "clase") nodo.setAttribute("class", valor);
    else if (nombre === "estilo") for (const [propiedad, v] of Object.entries(valor)) nodo.style.setProperty(propiedad, v);
    else if (nombre === "href") {
      const destino = segura(String(valor));
      if (!destino) continue;
      if (/^https?:/.test(destino)) {
        nodo.setAttribute("href", "#/");
        nodo.setAttribute("data-afuera", destino);
        continue;
      }
      nodo.setAttribute("href", destino);
      if (/^https?:/.test(destino)) {
        nodo.setAttribute("target", "_blank");
        nodo.setAttribute("rel", "noopener noreferrer");
      }
    } else nodo.setAttribute(nombre, valor === true ? "" : String(valor));
  }
  nodo.append(...hijos.flat(Infinity).filter((hijo) => hijo !== null && hijo !== undefined && hijo !== false));
  return nodo;
}

export const h = (etiqueta, atributos, ...hijos) => armar(document.createElement(etiqueta), atributos, hijos);
export const s = (etiqueta, atributos, ...hijos) => armar(document.createElementNS(SVG, etiqueta), atributos, hijos);

export function reemplazar(caja, nodo) {
  const foco = caja.contains(document.activeElement) ? document.activeElement.dataset?.k : null;
  const abiertos = new Map([...caja.querySelectorAll("details[data-k]")].map((d) => [d.dataset.k, d.open]));
  const marcadas = new Map([...caja.querySelectorAll("input[type=checkbox][data-k]")].map((c) => [c.dataset.k, c.checked]));
  caja.replaceChildren(nodo);
  for (const d of caja.querySelectorAll("details[data-k]")) if (abiertos.has(d.dataset.k)) d.open = abiertos.get(d.dataset.k);
  for (const c of caja.querySelectorAll("input[type=checkbox][data-k]")) if (marcadas.has(c.dataset.k) && !c.disabled) c.checked = marcadas.get(c.dataset.k);
  if (foco) caja.querySelector(`[data-k="${CSS.escape(foco)}"]`)?.focus({ preventScroll: true });
}
