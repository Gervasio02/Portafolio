// Arranque: elige la herramienta según la ruta y muestra la sesión de prueba.
import { $, api, avisar, botonBorrar, h, hacer, olvidarSesion, usarClave } from "./comun.js";

const TITULOS = { datalab: "DataLab", docflow: "DocFlow", cloudops: "CloudOps", admin: "Administración" };
const pagina = location.pathname.replace(/^\/|\/$/g, "");
const vista = $("vista");

const PUERTAS = [
  ["datalab", "DataLab", "Subes una planilla desordenada y te devuelve los datos limpios, un informe de qué estaba mal y respuestas en gráficos.", "Ordenar una planilla"],
  ["docflow", "DocFlow", "Lee facturas, comprueba RUT, IVA y totales, y avisa si un folio se repite antes de que alguien lo pague dos veces.", "Revisar una factura"],
  ["cloudops", "CloudOps", "Comprueba si las apps de este portafolio están respondiendo, cuánto tardan y deja registro de cada caída.", "Ver los servicios"],
];

function portada(perdida) {
  vista.append(
    h("h1", {}, perdida ? "Esa página no existe" : "Tres herramientas para probar ahora"),
    h("p", { class: "bajada" }, perdida
      ? "La dirección no corresponde a ningún laboratorio. Estos son los que hay:"
      : "Son versiones pequeñas de problemas que tiene casi cualquier empresa. No necesitas cuenta: recibes un espacio propio que se borra solo."),
    h("div", { class: "puertas" }, PUERTAS.map(([id, nombre, texto, accion]) =>
      h("a", { class: "puerta", href: `/${id}`, "data-vista": id }, h("strong", {}, nombre), h("span", {}, texto), h("span", {}, `${accion} →`)))));
}

async function sesion() {
  const linea = $("sesion");
  try {
    const datos = await api("session");
    if (datos.guest_mode && datos.owner.startsWith("invitado-")) {
      linea.append("Estás en un espacio de prueba propio: nadie más ve lo que subes y se borra solo a las 24 horas. ",
        botonBorrar("Borrar mis datos ahora", "Sí, borrar todo", async () => {
          await api("session", { method: "DELETE" });
          olvidarSesion();
          location.reload();
        }));
    } else if (datos.isolated) linea.append(`Sesión de ${datos.owner}: tus registros están separados de los demás.`);
    else linea.append("Servidor local sin claves: los registros se guardan en este equipo.");
  } catch (error) {
    if (error.estado !== 401) return;
    // Instalación con claves propias y sin modo invitado.
    const clave = h("input", { type: "password", autocomplete: "current-password", maxlength: "200", required: true });
    vista.replaceChildren(h("form", { class: "panel", onsubmit: (e) => {
      e.preventDefault();
      usarClave(clave.value);
      location.reload();
    } }, h("h1", {}, "Acceso con clave"), h("p", {}, "Este servidor no admite invitados."), h("label", {}, "Clave de acceso", clave), h("p", {}, h("button", { class: "principal" }, "Entrar"))));
    avisar("");
  }
}

if (TITULOS[pagina]) {
  document.title = `${TITULOS[pagina]} · Laboratorios de Gervasio Torres`;
  document.body.dataset.vista = pagina;
  document.querySelector(`nav [data-lab="${pagina}"]`)?.setAttribute("aria-current", "page");
  const { montar } = await import(`./${pagina}.js`);
  if (pagina === "admin") montar(vista);
  else {
    // La sesión primero, para no pedir dos espacios de prueba a la vez.
    await sesion();
    if (!vista.children.length) await hacer(null, "Cargando…", () => montar(vista));
  }
} else portada(pagina !== "");
