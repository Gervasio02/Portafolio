import { h } from "../dom.js";
import { hora } from "../formato.js";
import { fechaDe, NOTA } from "../real.js";
import { foto } from "../vivo.js";

const TONO = { "en-linea": "en-linea", "con-error": "caida", tarda: "aviso", "no-responde": "aviso" };
export function mapaReal() {
  const { apps, sitio, novedades } = foto();
  return { apps: apps.map(({ id, nombre, estado }) => ({ id, nombre, estado })), portada: sitio.portada, novedad: novedades.notas[0] ?? null, novedades: novedades.estado, medido: Math.max(...apps.map((a) => a.momento ?? 0)), fuentes: [] };
}
export const nota = ({ medido }) => h("p", { clase: "frescura" }, `${medido ? `Apps y portada con estado real, medido a las ${hora(medido)}` : "Midiendo las apps y la portada"}. Lo demás no se puede consultar desde un navegador y va sin estado. ${NOTA}`);

export function piezas({ apps, portada, novedad, novedades }) {
  const labs = apps.find((a) => a.id === "labs");
  const nodos = [
    { id: "repo", columna: 1, nombre: "Repositorio", texto: "Público, en GitHub", tono: "nota" },
    { id: "dominio", columna: 1, nombre: "Dominio", texto: "Con certificado", tono: "nota" },
    { id: "actions", columna: 2, nombre: "GitHub Actions", texto: novedad ? `último cambio, ${fechaDe(novedad.fecha)}` : novedades === "leyendo" ? "Leyendo" : "Sin datos", tono: "nota" },
    { id: "acr", columna: 3, nombre: "Imágenes", texto: "Registro de Azure", tono: "nota" },
    { id: "pages", columna: 3, nombre: "Portada", texto: portada ? (portada.bien ? "GitHub Pages, responde" : `error ${portada.estado}`) : "GitHub Pages", tono: !portada ? "sin-datos" : portada.bien ? "en-linea" : "caida" },
    { id: "postgres", columna: 5, nombre: "PostgreSQL", texto: "Guarda los datos de las apps", tono: "nota" },
    { id: "contacto", columna: 5, nombre: "Contacto", texto: "Formulario de la portada", tono: TONO[labs.estado] ?? "sin-datos" },
    { id: "asistente", columna: 5, nombre: "Asistente", texto: "Red propia, en el navegador", tono: "nota" },
  ];
  const lineas = [
    ["repo", "actions", "Cada cambio en main inicia las pruebas"], ["actions", "pages", "Publica la portada si pasan"], ["actions", "acr", "Sube la imagen de cada app si pasan"],
    ["dominio", "pages", "El DNS lleva a los visitantes a la portada"], ["pages", "azure", "Despierta las apps cuando alguien entra"], ["acr", "azure", "Entrega la versión que corre cada app"],
    ...CON_BASE.filter((id) => apps.some((a) => a.id === id)).map((id) => [`app-${id}`, "postgres", `${apps.find((a) => a.id === id).nombre} guarda sus datos`]),
    ["app-labs", "contacto", "Recibe los mensajes del formulario"], ["app-labs", "asistente", "Responde lo que la red propia no sabe"],
  ];
  return { nodos, lineas };
}
const CON_BASE = ["taskflow", "bodeganet", "reservaya", "tiendanova", "snake"];
