import { aviso } from "./piezas.js";
import * as simulador from "./simulador.js";
import { alMedir } from "./vivo.js";
import { mapaReal } from "./vistas/mapa-piezas.js";

export { ErrorApi } from "./simulador.js";

const tardar = (ms) => new Promise((seguir) => setTimeout(seguir, ms));
const copia = (dato) => (dato === undefined ? {} : structuredClone(dato));

export async function leer(ruta) {
  if (ruta === "/mapa") return mapaReal();
  await tardar(60);
  return copia(simulador.leer(ruta));
}
export async function enviar(ruta, cuerpo = {}) {
  await tardar(380);
  const respuesta = copia(simulador.enviar(ruta, cuerpo));
  const texto = simulador.decir(ruta);
  if (texto) aviso(texto);
  return respuesta;
}
export const salir = async () => simulador.salir();

export const escuchar = (alAvisar, senal) => new Promise((seguir, cortar) => {
  const callar = simulador.alCambiar(alAvisar);
  const dejar = alMedir(() => ["vivo", "estados"].forEach((tema) => alAvisar("cambio", tema)));
  senal.addEventListener("abort", () => {
    callar();
    dejar();
    cortar(senal.reason);
  }, { once: true });
  alAvisar("listo", "");
});
