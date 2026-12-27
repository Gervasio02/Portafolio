import { leer } from "../api.js";
import { h } from "../dom.js";
import { duracion, hora, numero, plural } from "../formato.js";
import { controles as deSereno, estado, glifo, marca, seccion } from "../piezas.js";
import { controles, cuandoSeMidio, dicho, fechaDe, leyendaTira, medirAhora, NOTA, rotulo, tablaTira, tira } from "../real.js";
import { foto } from "../vivo.js";
import { enPalabras, situacion } from "./problemas.js";

const NUMEROS = ["Cero", "Una", "Dos", "Tres", "Cuatro", "Cinco", "Seis", "Siete", "Ocho", "Nueve", "Diez"];
const enLetras = (n) => (NUMEROS[n] ?? String(n)).toLowerCase();

function ronda({ apps }) {
  const lahora = `Son las ${hora(Date.now())}`;
  const cuantas = (...cuales) => apps.filter((a) => cuales.includes(a.estado));
  const bien = cuantas("en-linea").length;
  const mal = cuantas("con-error", "tarda", "no-responde");
  if (bien === apps.length) return `${lahora} y las ${enLetras(bien)} apps responden.`;
  if (cuantas("sin-medir").length === apps.length) return `${lahora} y no pude medir ninguna app.`;
  if (mal.length === 1) return `${lahora} y ${mal[0].nombre} ${{ "con-error": "responde con error", tarda: "tarda en responder", "no-responde": "no respondió" }[mal[0].estado]}.`;
  if (mal.length) return `${lahora} y hay ${enLetras(mal.length)} apps que no responden bien.`;
  return bien ? `${lahora}. ${bien === 1 ? "Una app responde" : `${NUMEROS[bien] ?? bien} apps responden`} y sigo comprobando.` : `${lahora} y estoy comprobando las apps.`;
}
function recuento(apps) {
  const partes = [["en-linea", "encendida", "encendidas"], ["comprobando", "comprobando", "comprobando"], ["tarda", "tarda en responder", "tardan en responder"], ["no-responde", "no respondió", "no respondieron"], ["con-error", "con error", "con error"], ["sin-medir", "sin medir", "sin medir"]]
    .map(([id, uno, varios]) => [apps.filter((a) => a.estado === id).length, uno, varios]).filter(([n]) => n).map(([n, uno, varios]) => `${n} ${n === 1 ? uno : varios}`);
  return partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}` : partes[0];
}
const alertas = (apps) => {
  const malas = apps.filter((a) => ["con-error", "tarda", "no-responde"].includes(a.estado));
  return malas.length > 0 && h("section", { clase: "alertas", "aria-label": "Apps que no responden bien" }, malas.map((a) => h("div", { clase: `alerta ${a.estado === "con-error" ? "grave" : ""}` }, glifo(a.estado),
    h("div", null, h("strong", null, `${a.nombre}: ${estado(a.estado).textContent.toLowerCase()}`), h("p", null, dicho(a))), h("div", { clase: "acciones" }, h("a", { clase: "boton", href: `#/apps/${a.id}`, "data-k": `g-${a.id}` }, "Ver detalle")))));
};
const franja = ({ apps, historial }) => h("div", { clase: "franja m-con-tira" },
  h("div", { clase: "fila cabeza" }, h("span"), h("div", { clase: "eje", "aria-hidden": "true" }, h("span", { clase: "m-desde" }, "hace 30 días"), h("span", { clase: "ahora" }, "hoy")), h("span")),
  apps.map((a) => h("div", { clase: `fila es-${a.estado === "con-error" ? "caida" : a.estado}` },
    h("a", { clase: "nombre", href: `#/apps/${a.id}`, "data-k": `fila-${a.id}` }, a.nombre, estado(a.estado), a.momento && a.ms !== null && h("small", null, `${duracion(a.ms)} a las ${hora(a.momento)}`)),
    tira(a.nombre, historial.servicios[a.id], historial), controles(a, { corto: true }))),
  h("div", { clase: "pie-franja" }, leyendaTira(), tablaTira("franja", apps, historial)));

function lecturas({ apps, sitio, novedades, historial }) {
  const lectura = (href, titulo, valor, detalle) => h("a", { href, "data-k": `l-${titulo}` }, h("span", null, titulo), h("strong", null, valor), h("small", null, detalle));
  const sin = (x) => (x.estado === "leyendo" ? "Leyendo" : "Sin datos");
  const medidas = apps.filter((a) => a.estado === "en-linea");
  const rapida = medidas.length ? medidas.reduce((a, b) => (b.ms < a.ms ? b : a)) : null;
  const suma = Object.values(historial.servicios).reduce((n, s) => ({ m: n.m + s.mediciones, ok: n.ok + s.dias.reduce((k, d) => k + d.ok, 0) }), { m: 0, ok: 0 });
  const nota = novedades.notas[0];
  return h("div", { clase: "lecturas" },
    lectura("#/portafolio", "Páginas publicadas", sitio.estado === "listo" ? numero(Math.max(sitio.rutas.length, sitio.paginas.length)) : sin(sitio), sitio.paginas.length ? `${sitio.paginas.filter((p) => p.bien).length} responden` : "según el mapa del sitio"),
    lectura("#/portafolio", "Último cambio publicado", nota ? fechaDe(nota.fecha) : sin(novedades), nota ? nota.titulo : "novedades del portafolio"),
    lectura("#/estadisticas", "Respondieron en 30 días", suma.m ? `${numero((suma.ok / suma.m) * 100, 1)} %` : sin(historial), suma.m ? `de ${plural(suma.m, "medición", "mediciones")} de visitantes` : "historial público"),
    lectura("#/apps", "La más rápida ahora", rapida ? rapida.nombre : "Midiendo", rapida ? duracion(rapida.ms) : "primera medición en curso"));
}

function delAgente({ agente }) {
  const [i] = agente.abiertos.filter((x) => x.gravedad < 3);
  const { encargo } = agente;
  if (!i) return agente.resueltos.slice(0, 1).map((x) => h("div", { clase: "alerta resuelta" }, glifo("bien", "en-linea"), h("div", null, h("strong", null, `Resuelto: ${x.titulo}`), h("p", null, x.resultado))));
  const grave = i.estado !== "comprobando";
  return h("div", { clase: `alerta ${grave ? "grave" : ""}`, role: "status" }, glifo(grave ? "caida" : "aviso"),
    h("div", null, h("strong", null, i.titulo), h("p", { clase: "en-curso" }, marca(...situacion(i, agente))), encargo?.estado === "trabajando" && encargo.ultimo && h("p", null, encargo.ultimo.texto)),
    h("div", { clase: "acciones" }, h("a", { clase: "boton", href: "#/problemas", "data-k": "ver-problemas" }, "Ver")));
}
const pendientes = (lista) => lista.length > 0 && h("ol", { clase: "pendientes" }, lista.map((p) => h("li", { clase: `g${p.gravedad}` }, glifo(p.gravedad === 3 ? "nota" : "aviso", p.gravedad === 3 ? "sin-datos" : "aviso"),
  h("a", { href: p.destino, "data-k": `p-${p.id}` }, p.titulo), h("span", null, p.detalle), h("em", null, p.gravedad === 3 ? "Cuando puedas" : "Por revisar"))));

export const hoy = {
  temas: ["vivo", "practica", "problemas", "suscripciones", "empleo"],
  cargar: async () => ({ real: foto(), practica: await leer("/practica") }),
  cadaMinuto: true,
  dibujar({ real, practica }) {
    const { app } = practica;
    return h("div", null,
      h("header", { clase: "ronda" }, h("div", null, h("h1", null, ronda(real)), h("p", null, `${recuento(real.apps)}. ${cuandoSeMidio(real)} `, medirAhora()))),
      alertas(real.apps),
      seccion("Tus apps", [rotulo("Estado real", true), " ", NOTA], franja(real)),
      lecturas(real),
      h("section", { clase: "seccion m-inventado" }, h("div", { clase: "titulo" }, h("h2", null, "Caso de práctica"), h("p", null, rotulo("Datos inventados"), " Vivero Quillay no existe: falla para que veas cómo trabaja el agente.")),
        delAgente(practica),
        h("div", { clase: "franja" }, h("div", { clase: `fila es-${app.estado}` }, h("a", { clase: "nombre", href: `#/apps/${app.id}`, "data-k": `fila-${app.id}` }, app.nombre, estado(app.estado)), h("p", { clase: "m-de-que" }, "Agente: ", enPalabras(practica.agente)), deSereno(app, { breve: true }))),
        pendientes(practica.pendientes)));
  },
};
