// Arranque: elige la herramienta según la ruta y muestra la sesión de prueba.
import { $, api, avisar, botonBorrar, h, hacer, olvidarSesion, usarClave } from "./comun.js";

const TITULOS = { datalab: "DataLab", docflow: "DocFlow", cloudops: "CloudOps", admin: "Administración" };
const pagina = location.pathname.replace(/^\/|\/$/g, "");
const vista = $("vista");

const celdas = (filas) => filas.map((f) => h("tr", {}, f.map((c) => {
  const [texto, marca] = [c].flat();
  return h("td", { class: marca }, texto);
})));
const hojita = (titulo, filas) => h("table", {}, h("caption", {}, titulo), h("tbody", {}, celdas(filas)));

// Cada mesa muestra su propio papel: la planilla, la factura y el libro.
const MESAS = [
  ["datalab", "Me mandaron esta planilla", "DataLab quita las filas repetidas, pinta lo que no calza y te explica cada celda.", "Ordenar la planilla", () =>
    h("div", { class: "antes-despues" },
      hojita("Como llegó", [["Talca", "Rodillo", "26.910"], ["Maipú", "Taladro", "183.960"], [["Maipú", "m-repetida"], ["Taladro", "m-repetida"], ["183.960", "m-repetida"]], [["", "m-hueco"], "Llaves", "112.410"], ["Talca", "Pintura", ["por confirmar", "m-texto"]]]),
      hojita("Como queda", [["Talca", "Rodillo", "26.910"], ["Maipú", "Taladro", "183.960"], [["Quitada", "m-quitada"], ["", "m-quitada"], ["", "m-quitada"]], [["Falta", "m-hueco"], "Llaves", "112.410"], ["Talca", "Pintura", ["por confirmar", "m-texto"]]]))],
  ["docflow", "¿Pago esta factura?", "DocFlow revisa RUT, fecha, IVA y folio repetido sobre el mismo papel. La decisión la tomas tú.", "Revisar la factura", () =>
    h("div", { class: "papelito" },
      h("strong", {}, "Pinturas Andinas Ltda."),
      h("div", { class: "recuadro" }, "R.U.T. 76.987.654-5", h("br"), "Factura", h("br"), "N° 388"),
      h("dl", {}, h("div", {}, h("dt", {}, "Neto"), h("dd", {}, "$80.000")), h("div", { class: "marcado" }, h("dt", {}, "IVA 19 %"), h("dd", {}, "$12.000")), h("div", {}, h("dt", {}, "Total"), h("dd", {}, "$92.000"))),
      h("p", { class: "al-margen" }, "El 19 % de $80.000 es $15.200."))],
  ["cloudops", "¿Qué pasó en mi turno?", "CloudOps hace la ronda por las apps de este portafolio y deja escrito qué se cayó, desde cuándo y qué se hizo.", "Abrir el libro de turno", () =>
    h("ol", { class: "renglones" },
      h("li", {}, h("span", {}, "02:10"), h("span", {}, "TiendaNova"), h("span", {}, "Sin novedad")),
      h("li", { class: "mal" }, h("span", {}, "02:40"), h("span", {}, "Snake"), h("span", {}, "No responde")),
      h("li", {}, h("span", {}, "03:05"), h("span", {}, "Snake"), h("span", {}, "Volvió"))) ],
];

function portada(perdida) {
  vista.append(
    h("div", { class: "saludo" },
      h("h1", {}, perdida ? "Esa página no existe" : "Hay trabajo en tres mesas"),
      h("p", {}, perdida
        ? "La dirección no corresponde a ningún laboratorio. Estos son los que hay."
        : "Elige una y siéntate. No necesitas cuenta: recibes un espacio propio con datos ficticios, que se borra solo a las 24 horas.")),
    h("div", { class: "puertas" }, MESAS.map(([id, titulo, texto, accion, papel]) =>
      h("article", { class: "puerta", "data-mesa": id },
        h("h2", {}, titulo), h("p", {}, texto), h("a", { class: "boton", href: `/${id}` }, accion),
        h("div", { "aria-hidden": "true" }, papel())))));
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
  document.querySelector(`nav [data-lab="${pagina}"]`)?.setAttribute("aria-current", "page");
  const { montar } = await import(`./${pagina}.js`);
  if (pagina === "admin") montar(vista);
  else {
    // La sesión primero, para no pedir dos espacios de prueba a la vez.
    await sesion();
    if (!vista.children.length) await hacer(null, "Cargando…", () => montar(vista));
  }
} else portada(pagina !== "");
