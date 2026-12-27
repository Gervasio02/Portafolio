import { aviso } from "./piezas.js";
import * as simulador from "./simulador.js";

export { ErrorApi } from "./simulador.js";

const tardar = (ms) => new Promise((seguir) => setTimeout(seguir, ms));
const copia = (dato) => (dato === undefined ? {} : structuredClone(dato));

export async function leer(ruta) {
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
  senal.addEventListener("abort", () => {
    callar();
    cortar(senal.reason);
  }, { once: true });
  alAvisar("listo", "");
});
