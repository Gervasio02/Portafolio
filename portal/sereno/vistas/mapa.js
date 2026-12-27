import { leer } from "../api.js";
import { h, s } from "../dom.js";
import { diasHasta, plural } from "../formato.js";
import { encabezado, ESTADOS, frescura, glifo, seccion, vacio } from "../piezas.js";

function piezas(m) {
  const falladas = m.pruebas?.filter((p) => p.conclusion === "failure").length ?? 0;
  const base = m.bases?.[0];
  const groq = m.proveedores?.find((p) => p.id === "groq");
  const nodos = [
    { id: "repo", columna: 1, nombre: "Repositorio", texto: m.repo ?? "GitHub", tono: m.repo ? "en-linea" : "sin-datos" },
    { id: "dominio", columna: 1, nombre: "Dominio", texto: m.dominio ? `${m.dominio.dominio}, en Hostinger` : "Sin datos",
      tono: !m.dominio ? "sin-datos" : m.dominio.dnsEsperado === false ? "aviso" : "en-linea" },
    { id: "actions", columna: 2, nombre: "GitHub Actions", texto: m.pruebas ? (falladas ? plural(falladas, "flujo con fallas", "flujos con fallas") : "pruebas aprobadas") : "Sin datos",
      tono: !m.pruebas ? "sin-datos" : falladas ? "aviso" : "en-linea" },
    { id: "acr", columna: 3, nombre: "Imágenes", texto: "Azure Container Registry", tono: "nota" },
    { id: "pages", columna: 3, nombre: "Portada", texto: "GitHub Pages, siempre encendida", tono: m.portal.bien === null ? "sin-datos" : m.portal.bien ? "en-linea" : "caida" },
    { id: "postgres", columna: 5, nombre: "PostgreSQL", texto: base ? `versión ${base.version}, ${base.region}` : "Sin datos", tono: !base ? "sin-datos" : base.estado === "Ready" ? "en-linea" : "caida" },
    { id: "groq", columna: 5, nombre: "Groq", texto: "respaldo del asistente", tono: !groq?.nivel ? "sin-datos" : groq.nivel === "none" ? "en-linea" : "aviso" },
  ];
  const lineas = [
    ["repo", "actions", "Cada cambio en main inicia las pruebas"], ["actions", "pages", "Publica la portada si pasan"],
    ["actions", "acr", "Sube la imagen de cada app si pasan"], ["dominio", "pages", "El DNS lleva a los visitantes a la portada"],
    ["pages", "azure", "Despierta las apps cuando alguien entra"], ["acr", "azure", "Entrega la versión que corre cada app"],
    ...m.apps.filter((a) => a.usaBase).map((a) => [`app-${a.id}`, "postgres", `${a.nombre} guarda sus datos`]),
    ["app-labs", "groq", "Responde lo que la red propia no sabe"],
  ];
  return { nodos, lineas };
}
const FORMA = { "en-linea": "en-linea", aviso: "aviso", caida: "caida", "sin-datos": "sin-datos", nota: "nota" };

export const mapa = {
  temas: ["apps", "azure", "estados", "github", "sitios", "dominios", "proveedores"],
  cargar: (_, uso) => leer("/mapa", { uso }),
  dibujar(m) {
    const { nodos, lineas } = piezas(m);
    const nombres = Object.fromEntries([...nodos.map((n) => [n.id, n.nombre]), ["azure", "Azure Container Apps"], ...m.apps.map((a) => [`app-${a.id}`, a.nombre])]);
    const detalle = h("div", { clase: "conexiones", "aria-live": "polite" });
    const trazos = s("svg", { clase: "trazos", "aria-hidden": "true" });
    let elegido = null;

    const tocan = (id) => lineas.filter(([a, b]) => a === id || b === id || (id.startsWith("app-") && (a === "azure" || b === "azure")));
    const boton = (id, contenido, clase) => h("button", { type: "button", clase: `nodo ${clase ?? ""}`, "data-k": `n-${id}`, "data-nodo": id, "aria-pressed": "false", onclick: () => {
      elegir(elegido === id ? null : id);
      if (elegido && getComputedStyle(trazos).display === "none") detalle.scrollIntoView({ block: "center" });
    } }, contenido);
    const nodo = (n) => boton(n.id, [h("strong", null, glifo(FORMA[n.tono], n.tono === "nota" ? "sin-datos" : n.tono), n.nombre), h("span", null, n.texto)]);
    const columna = (n) => h("div", { clase: `columna c${n}` }, nodos.filter((x) => x.columna === n).map(nodo));

    const plano = h("div", { clase: "plano" }, trazos, columna(1), columna(2), columna(3),
      h("div", { clase: "columna c4 grupo", "data-nodo": "azure" }, h("h2", null, "Azure Container Apps"),
        m.apps.map((a) => boton(`app-${a.id}`, [glifo(a.estado), h("strong", null, a.nombre, h("span", { clase: "oculto" }, `, ${ESTADOS[a.estado].toLowerCase()}`))], "app"))),
      columna(5));

    function elegir(id) {
      elegido = id;
      const suyas = id ? tocan(id) : [];
      const vecinos = new Set(suyas.flat());
      for (const b of plano.querySelectorAll("button.nodo")) {
        b.setAttribute("aria-pressed", String(b.dataset.nodo === id));
        b.classList.toggle("aparte", Boolean(id) && b.dataset.nodo !== id && !vecinos.has(b.dataset.nodo) && !(vecinos.has("azure") && b.dataset.nodo.startsWith("app-") && !id.startsWith("app-")));
      }
      for (const t of trazos.querySelectorAll("path")) {
        const activa = suyas.some(([a, b]) => a === t.dataset.a && b === t.dataset.b);
        t.setAttribute("class", !id ? "" : activa ? "activa" : "aparte");
      }
      detalle.replaceChildren(...(id
        ? [h("h2", null, nombres[id]), h("ul", null, suyas.map(([a, b, texto]) => h("li", null, h("strong", null, `${nombres[a]} a ${nombres[b]}`), h("span", null, `${texto}.`)))),
          id.startsWith("app-") && h("a", { href: `#/apps/${id.slice(4)}` }, "Ver la ficha de la app")].filter(Boolean)
        : [h("p", null, "Elige una pieza para ver con qué se conecta y para qué.")]));
    }

    function trazar() {
      const marco = plano.getBoundingClientRect();
      if (!marco.width || getComputedStyle(trazos).display === "none") return;
      trazos.setAttribute("viewBox", `0 0 ${marco.width} ${marco.height}`);
      const caja = (id) => plano.querySelector(`[data-nodo="${id}"]`).getBoundingClientRect();
      trazos.replaceChildren(...lineas.map(([a, b]) => {
        const [p, q] = [caja(a), caja(b)];
        const [x1, y1, x2, y2] = [p.right - marco.left, p.top + p.height / 2 - marco.top, q.left - marco.left, q.top + q.height / 2 - marco.top];
        const fin = b === "azure" ? Math.min(Math.max(y1, q.top - marco.top + 24), q.bottom - marco.top - 24) : y2;
        const medio = (x1 + x2) / 2;
        const t = s("path", { d: `M${x1} ${y1}C${medio} ${y1} ${medio} ${fin} ${x2} ${fin}` });
        t.dataset.a = a;
        t.dataset.b = b;
        return t;
      }));
      elegir(elegido);
    }
    new ResizeObserver(trazar).observe(plano);
    elegir(null);

    return h("div", null,
      encabezado("Mapa", "De un cambio en main a una app en línea, y de un visitante a sus datos."),
      m.fuentes.filter((f) => f.estado === "error" || f.estado === "sin-conectar").map(frescura),
      plano, detalle,
      seccion("Otros productos", "Viven en sus propios servidores. El panel solo mira su dirección pública.",
        !m.otros ? vacio("Leyendo los sitios") : m.otros.length ? h("ul", { clase: "flujos" }, m.otros.map((o) => h("li", null, h("a", { href: o.url }, o.nombre), h("span", { clase: "estado" }, glifo(o.bien ? "en-linea" : "caida"), o.detalle), h("span", null, o.ms ? `${o.ms} ms` : ""))))
          : vacio("Ninguno configurado")),
      m.dominio?.certificado && h("p", { clase: "frescura" }, `El certificado del portafolio se renueva solo; al actual le quedan ${plural(diasHasta(m.dominio.certificado.vence), "día", "días")}.`));
  },
};
