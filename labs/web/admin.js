// Administración: la clave del panel se comprueba en el servidor en cada
// petición y aquí solo vive en memoria; al cerrar la pestaña se pierde.
import { botonBorrar, cuenta, fecha, h, hacer, numero, tabla } from "./comun.js";

const SERVICIOS = {
  visitas_en_postgresql: ["Las visitas y los mensajes se guardan en PostgreSQL", "Las visitas y los mensajes están en SQLite: se pierden al reiniciar la app"],
  asistente_ia: ["El asistente puede usar IA de respaldo", "Falta ASISTENTE_IA_CLAVE: el asistente usa solo sus respuestas propias"],
  aviso_discord: ["Los mensajes de contacto avisan en Discord", "Sin aviso en Discord: hay que revisar los mensajes aquí o en el panel"],
  ubicacion_aproximada: ["Se guarda la ciudad aproximada de cada visita", "No se guarda la ubicación de las visitas"],
  lector_de_imagenes: ["DocFlow puede leer imágenes", "Falta Tesseract: DocFlow no puede leer imágenes"],
  clave_larga: ["La clave del panel tiene 16 caracteres o más", "La clave del panel es corta: usa 16 caracteres o más"],
};
const peso = (b) => (b >= 1048576 ? `${numero(b / 1048576)} MB` : `${numero(Math.ceil(b / 1024))} KB`);

export function montar(vista) {
  let clave = "";
  const pedir = async (ruta, metodo = "GET") => {
    const r = await fetch(`/api/panel/${ruta}`, { method: metodo, headers: { Authorization: `Bearer ${clave}` }, cache: "no-store" });
    const datos = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(datos.detail || "No se pudo completar la acción.");
    return datos;
  };
  const campo = h("input", { type: "password", id: "clave", required: true, autocomplete: "current-password" });
  const boton = h("button", { class: "principal" }, "Entrar");

  const acceso = () => {
    clave = "";
    campo.value = "";
    vista.replaceChildren(
      h("h1", {}, "Administración"),
      h("p", { class: "bajada" }, "Es solo para Gervasio y usa la misma clave del panel de visitas. Para probar las herramientas no hace falta: los tres laboratorios están abiertos."),
      h("form", { class: "panel", onsubmit: (e) => {
        e.preventDefault();
        clave = campo.value;
        hacer(boton, "Comprobando la clave…", cargar);
      } }, h("label", {}, "Clave del panel", campo), h("p", {}, boton)));
  };

  async function cargar() {
    const [labs, resumen] = await Promise.all([pedir("laboratorios"), pedir("resumen?dias=1")]);
    const cifra = (n, t, clase) => h("div", { class: clase }, h("dt", {}, t), h("dd", {}, n));
    const accion = (f) => async () => {
      const texto = await f();
      await cargar();
      return texto;
    };
    vista.replaceChildren(
      h("div", { class: "fila" }, h("h1", {}, "Administración"), h("button", { type: "button", onclick: (e) => hacer(e.currentTarget, "Actualizando…", cargar) }, "Actualizar"), h("button", { type: "button", onclick: acceso }, "Salir")),
      h("dl", { class: "balance" },
        cifra(numero(labs.vigentes), labs.vigentes === 1 ? "sesión abierta" : "sesiones abiertas", "destaca"),
        cifra(numero(labs.totales.datasets), "archivos en DataLab"),
        cifra(numero(labs.totales.documents), "facturas en DocFlow"),
        cifra(peso(labs.totales.bytes), `de ${peso(labs.cupos.bytes_totales)} usados`)),
      h("section", {}, h("h2", {}, "Configuración"),
        h("ul", { class: "hallazgos" }, Object.entries(SERVICIOS).map(([k, [si, no]]) => h("li", { class: labs.servicios[k] ? "bien" : null }, labs.servicios[k] ? si : no)))),
      h("section", {}, h("h2", {}, "Sesiones de prueba"),
        h("p", { class: "suave" }, "Ves cuánto ocupa cada una, no lo que contiene. Cerrar una sesión borra sus datos."),
        labs.vencidas ? h("p", {}, `${cuenta(labs.vencidas, "sesión vencida ocupa", "sesiones vencidas ocupan")} espacio. `, botonBorrar("Borrar vencidas", "Sí, borrar", accion(async () => `${cuenta((await pedir("laboratorios/purgar", "POST")).borradas, "sesión borrada", "sesiones borradas")}.`))) : "",
        labs.sesiones.length
          ? tabla("Sesiones de prueba", [{ nombre: "Sesión" }, { nombre: "Creada" }, { nombre: "Archivos", num: true }, { nombre: "Facturas", num: true }, { nombre: "Espacio", num: true }, { nombre: "" }],
            labs.sesiones.map((s) => [s.visitante, fecha(s.creada) + (s.vigente ? "" : " (vencida)"), numero(s.datasets), numero(s.documents), peso(s.bytes),
              botonBorrar("Cerrar", "Sí, cerrar", accion(async () => {
                await pedir(`laboratorios/sesiones/${s.visitante}`, "DELETE");
                return `Cerré la sesión ${s.visitante}.`;
              }), `Cerrar ${s.visitante}`)]))
          : h("p", { class: "vacio" }, "No hay sesiones de prueba en este momento.")),
      h("section", {}, h("h2", {}, "Mensajes de contacto"),
        h("p", { class: "suave" }, "Traen nombre y correo de personas reales: bórralos cuando ya no los necesites."),
        resumen.mensajes.length
          ? resumen.mensajes.map((m) => h("article", { class: "incidente" },
            h("h3", {}, m.nombre, " ", h("span", { class: `estado ${m.leido ? "" : "lento"}` }, m.leido ? "Leído" : "Nuevo")),
            h("p", { class: "suave chico" }, `${fecha(m.creado)} · ${m.correo}`),
            m.mensaje.split("\n").map((l) => h("p", {}, l)),
            h("div", { class: "fila" },
              h("button", { type: "button", onclick: (e) => hacer(e.currentTarget, "Guardando…", accion(async () => {
                await pedir(`mensajes/${m.id}/leido?leido=${!m.leido}`, "POST");
              })) }, m.leido ? "Marcar como nuevo" : "Marcar como leído"),
              botonBorrar("Borrar", "Sí, borrar", accion(async () => {
                await pedir(`mensajes/${m.id}`, "DELETE");
                return `Borré el mensaje de ${m.nombre}.`;
              }), `Borrar el mensaje de ${m.nombre}`))))
          : h("p", { class: "vacio" }, "No hay mensajes.")));
  }
  acceso();
}
