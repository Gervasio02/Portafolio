// Lista de rutas a partir de openapi.json, sin librerías externas.
import { $, h } from "./comun.js";

const GRUPOS = [
  ["DataLab", /^\/api\/datasets/],
  ["DocFlow", /^\/api\/documents/],
  ["CloudOps", /^\/api\/cloudops/],
  ["Sesión de prueba", /^\/(api\/(guest|session)|health)/],
  ["Servicios de la portada", /^\/api\/(contacto|visitas|asistente|publico)/],
  ["Privadas (exigen la clave del panel)", /^\/api\/panel/],
];
const QUE_HACE = {
  "POST /api/datasets": "Sube un CSV o XLSX (cuerpo binario) y devuelve los datos limpios con su informe.",
  "GET /api/datasets": "Lista tus archivos.",
  "GET /api/datasets/{ident}": "Un archivo con sus filas, perfil por columna y hallazgos.",
  "DELETE /api/datasets/{ident}": "Borra el archivo.",
  "GET /api/datasets/{ident}/export": "Descarga el resultado. Con excel=true usa punto y coma y tildes legibles en Excel.",
  "POST /api/datasets/{ident}/query": "Agrupa y calcula conteo, suma, promedio, mediana, mínimo o máximo.",
  "POST /api/documents": "Lee una factura pegada como texto.",
  "GET /api/documents": "Lista tus facturas con sus problemas detectados.",
  "POST /api/documents/upload": "Lee una factura en TXT, PDF con texto, PNG o JPG.",
  "GET /api/documents/{ident}": "Una factura con el registro de decisiones.",
  "DELETE /api/documents/{ident}": "Borra la factura y su registro.",
  "POST /api/documents/{ident}/review": "Aprueba o rechaza, con motivo. No aprueba si hay problemas.",
  "GET /api/cloudops": "Resumen e historial de comprobaciones.",
  "POST /api/cloudops/check": "Comprueba todos los servicios; una vez por minuto entre todos los visitantes.",
  "GET /api/cloudops/incidents": "Tus incidentes.",
  "POST /api/cloudops/incidents": "Registra un incidente.",
  "POST /api/cloudops/incidents/{ident}/resolve": "Marca el incidente como resuelto.",
  "GET /api/cloudops/alerts": "Tus reglas de alerta.",
  "PUT /api/cloudops/alerts/{service}": "Activa o ajusta una regla.",
  "POST /api/guest": "Crea un espacio de prueba temporal y entrega su token.",
  "GET /api/session": "Dice con qué identidad estás trabajando.",
  "DELETE /api/session": "Borra todos tus datos y cierra la sesión.",
  "GET /health": "Indica si el servicio está arriba.",
  "POST /api/contacto": "Recibe el formulario de contacto.",
  "POST /api/visitas": "Cuenta una visita anónima.",
  "POST /api/asistente/preguntas": "Guarda lo que el asistente no supo responder.",
  "POST /api/asistente/ia": "Responde con IA cuando la red propia no sabe.",
  "POST /api/publico/medicion": "Recibe cuánto tardó cada app, medido por el navegador.",
  "GET /api/publico/disponibilidad": "Historial de 30 días por app.",
  "GET /api/publico/metricas": "Visitas agregadas de 30 días.",
};
const caja = $("rutas");
try {
  const { paths } = await (await fetch("/openapi.json")).json();
  const rutas = Object.entries(paths).flatMap(([ruta, metodos]) => Object.keys(metodos).map((m) => [m.toUpperCase(), ruta]));
  caja.replaceChildren(...GRUPOS.map(([nombre, patron]) =>
    h("section", {}, h("h2", {}, nombre), rutas.filter(([, r]) => patron.test(r)).map(([m, r]) =>
      h("div", { class: "ruta" }, h("b", {}, m), h("code", {}, r), QUE_HACE[`${m} ${r}`] && h("p", { class: "suave" }, QUE_HACE[`${m} ${r}`]))))));
} catch {
  caja.replaceChildren(h("p", { class: "aviso error" }, "No pude cargar la lista de rutas. Recarga la página para intentarlo de nuevo."));
}
