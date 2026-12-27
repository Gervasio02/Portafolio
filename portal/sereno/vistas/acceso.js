import { enviar } from "../api.js";
import { h, s } from "../dom.js";
import { ESTADOS, glifo } from "../piezas.js";
import { NOTA } from "../real.js";
import { alMedir, foto } from "../vivo.js";

const CASAS = [[64, 58, "agua"], [84, 44, "nave"], [76, 48, "porton"], [58, 66, "plano"], [72, 52, "toldo"], [54, 46, "agua"], [60, 72, "torre"], [78, 46, "anexo"], [80, 56, "plano"]];
const TECHOS = {
  agua: (x, y, a) => `M${x - 5} ${y}L${x + a / 2} ${y - 20}L${x + a + 5} ${y}z`,
  nave: (x, y, a) => `M${x} ${y}V${y - 12}L${x + a / 2} ${y}V${y - 12}L${x + a} ${y}z`,
  plano: (x, y, a) => `M${x - 4} ${y}v-6h${a + 8}v6z`,
  porton: (x, y, a) => `M${x - 4} ${y}l6-12h${a - 4}l6 12z`,
  toldo: (x, y, a) => `M${x - 4} ${y}v-7h${a + 8}v7z`,
  anexo: (x, y, a) => `M${x - 4} ${y}v-6h${a + 8}v6zM${x + a * 0.3} ${y - 6}v-18h${a * 0.62}v18z`,
  torre: (x, y, a) => `M${x - 3} ${y}q${a / 2 + 3} -26 ${a + 6} 0z`,
};
function casa([ancho, alto, techo], cual) {
  const x = (100 - ancho) / 2;
  const y = 104 - alto;
  const ventanas = [];
  const filas = Math.floor((alto - 26) / 15);
  const columnas = Math.floor((ancho - 10) / 17);
  const margen = (ancho - columnas * 17 + 7) / 2;
  for (let f = 0; f < filas; f += 1) for (let c = 0; c < columnas; c += 1) ventanas.push(s("rect", { x: x + margen + c * 17, y: y + 8 + f * 15, width: 10, height: 9, clase: "m-ventana" }));
  const puerta = techo === "porton" ? s("path", { d: `M${x + 10} 104v-20h${ancho - 20}v20zM${x + 10} 90h${ancho - 20}M${x + 10} 97h${ancho - 20}`, clase: "m-puerta" }) : s("rect", { x: 45, y: 87, width: 10, height: 17, clase: "m-puerta" });
  return s("svg", { viewBox: "0 0 100 106", "aria-hidden": "true", clase: `m-casa m-${cual}` },
    s("path", { d: TECHOS[techo](x, y, ancho), clase: "m-techo" }), s("rect", { x, y, width: ancho, height: alto, clase: "m-muro" }), ventanas, puerta,
    techo === "toldo" && s("path", { d: `M${x - 2} 82h${ancho + 4}l-4 -9h${4 - ancho}z`, clase: "m-toldo" }), s("path", { d: "M0 104.500h100", clase: "m-vereda" }));
}

function calle() {
  const lista = h("ul", { clase: "m-calle", "aria-label": "Las apps del portafolio, medidas ahora" });
  let visto = "";
  const pintar = () => {
    const { apps } = foto();
    const firma = apps.map((a) => a.estado).join();
    if (firma === visto) return;
    visto = firma;
    lista.replaceChildren(...apps.map(({ nombre, estado }, i) => h("li", null, casa(CASAS[i % CASAS.length], estado), h("strong", null, nombre), h("span", { clase: "estado" }, glifo(estado), ESTADOS[estado]))));
  };
  pintar();
  const dejar = alMedir(() => (visto && !lista.isConnected ? dejar() : pintar()));
  return lista;
}

export function acceso(_, alEntrar) {
  const entrar = h("button", { type: "button", clase: "boton principal", onclick: async () => {
    entrar.disabled = true;
    await enviar("/sesion");
    alEntrar();
  } }, "Entrar como invitado");
  return h("main", { clase: "entrada m-entrada", id: "contenido" },
    h("div", { clase: "m-saludo" }, h("h1", null, "Sereno hace la ronda por mis apps"),
      h("p", null, "Los serenos recorrían las calles de noche con un farol y avisaban a viva voz cómo estaba todo. Este vigila las nueve apps de mi portafolio: si una se cae, la muestra primero y le pasa el problema a un agente para que lo repare."),
      h("p", null, "Es una herramienta de uso personal. Aquí la recorres sin clave ni registro: el estado de las apps es real y los datos personales son inventados."), entrar),
    calle(), h("p", { clase: "m-nota" }, `Las casas muestran lo que tu navegador mide en este momento. ${NOTA}`));
}
