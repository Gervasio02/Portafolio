import { h, s } from "./dom.js";
import { dia, DIA, duracion, fechaHora, hora, HORA, numero, plural } from "./formato.js";
import { conGlobo } from "./piezas.js";

export function unir(tramos, paso, desde, hasta) {
  const bloques = [];
  for (const { inicio, replicas } of tramos) {
    if (replicas === null) continue;
    const a = Math.max(inicio, desde);
    const b = Math.min(inicio + paso, hasta);
    if (b <= a) continue;
    const encendida = replicas > 0;
    const previo = bloques.at(-1);
    if (previo && previo.encendida === encendida && a - previo.fin < 60_000) previo.fin = b;
    else bloques.push({ inicio: a, fin: b, encendida });
  }
  return bloques;
}
export function completar(tramos, { estado, respuestas = [] }, paso, hasta) {
  const ultimo = tramos.at(-1);
  if (!ultimo || !["en-linea", "dormida"].includes(estado)) return tramos;
  const final = [];
  for (let t = ultimo.inicio + paso; t < hasta; t += paso) {
    final.push({ inicio: t, replicas: estado === "en-linea" || respuestas.some((r) => r >= t && r < t + paso) ? 1 : 0 });
  }
  return [...tramos, ...final];
}
export const encendida = (bloques) => bloques.filter((b) => b.encendida).reduce((n, b) => n + b.fin - b.inicio, 0);

const lugar = (inicio, fin, desde, hasta) => ({
  left: `${((inicio - desde) / (hasta - desde)) * 100}%`, width: `${((fin - inicio) / (hasta - desde)) * 100}%`,
});

function noches(desde, hasta) {
  const lista = [];
  const d = new Date(desde - DIA);
  d.setHours(21, 0, 0, 0);
  for (; d.getTime() < hasta; d.setDate(d.getDate() + 1)) {
    const fin = new Date(d);
    fin.setDate(fin.getDate() + 1);
    fin.setHours(7);
    const [a, b] = [Math.max(d.getTime(), desde), Math.min(fin.getTime(), hasta)];
    if (b > a) lista.push(h("i", { clase: "noche", estilo: lugar(a, b, desde, hasta) }));
  }
  return lista;
}

export function carril(nombre, bloques, desde, hasta, fallas = [], conNoche = true) {
  const total = encendida(bloques);
  const veces = bloques.filter((b) => b.encendida).length;
  const nodo = h("div", {
    clase: "carril", role: "img",
    "aria-label": bloques.length ? `${nombre}: encendida ${duracion(total)} en ${plural(veces, "tramo", "tramos")}${fallas.length ? `, con ${plural(fallas.length, "falla", "fallas")}` : ""}.` : `${nombre}: sin datos en este período.`,
  },
  conNoche && noches(desde, hasta),
  bloques.map((b) => h("i", { clase: b.encendida ? "bloque" : "reposo", estilo: lugar(b.inicio, b.fin, desde, hasta) })),
  fallas.map((t) => h("i", { clase: "falla", estilo: { left: lugar(t, t, desde, hasta).left } })));
  return conGlobo(nodo, (e) => {
    const caja = nodo.getBoundingClientRect();
    const t = desde + ((e.clientX - caja.left) / caja.width) * (hasta - desde);
    const falla = fallas.find((f) => Math.abs(f - t) < (hasta - desde) * 0.012);
    if (falla) return [nombre, `No respondió a las ${hora(falla)}`];
    const b = bloques.find((x) => t >= x.inicio && t <= x.fin);
    if (!b) return [nombre, `${fechaHora(t)}: sin datos de Azure`];
    return [nombre, `${b.encendida ? "Encendida" : "Durmiendo o apagada"} de ${hora(b.inicio)} a ${hora(b.fin)}`, duracion(b.fin - b.inicio)];
  });
}

export function ejeHoras(desde, hasta, cada = 3) {
  const marcas = [];
  const d = new Date(desde);
  d.setMinutes(0, 0, 0);
  for (d.setHours(d.getHours() + 1); d.getTime() < hasta - 1.9 * HORA; d.setHours(d.getHours() + 1)) {
    if (d.getHours() % cada) continue;
    const { left } = lugar(d.getTime(), d.getTime(), desde, hasta);
    if (parseFloat(left) < 2) continue;
    marcas.push(h("span", { clase: d.getHours() % 6 ? "menor" : hasta - d.getTime() < 4.3 * HORA ? "cerca" : null, estilo: { left } }, hora(d)));
  }
  return h("div", { clase: "eje", "aria-hidden": "true" }, marcas, h("span", { clase: "ahora" }, "ahora"));
}

export const leyenda = () => h("ul", { clase: "leyenda" },
  h("li", null, h("i", { clase: "muestra bloque" }), "Encendida"), h("li", null, h("i", { clase: "muestra reposo" }), "Durmiendo o apagada"),
  h("li", null, h("i", { clase: "muestra falla" }), "No respondió"), h("li", null, h("i", { clase: "muestra noche" }), "Noche, de 21 a 7"));

export function columnas(pares, { nombre, unidad, alto = 120, maximo = null, clase = "", escala = numero }) {
  const tope = maximo ?? Math.max(1, ...pares.map((p) => p.valor ?? 0));
  const paso = tope > 5 ? 10 ** Math.floor(Math.log10(tope)) : 1;
  const limite = [1, 2, 2.5, 5, 10].map((n) => n * paso).find((n) => n >= tope && Number.isInteger(n)) ?? tope;
  const total = pares.reduce((n, p) => n + (p.valor ?? 0), 0);
  return h("div", { clase: `columnas ${clase}`, role: "img", "aria-label": `${nombre}: ${unidad(total)} entre el ${dia(pares[0].dia)} y el ${dia(pares.at(-1).dia)}.` },
    h("div", { clase: "escala", "aria-hidden": "true" }, h("span", null, escala(limite)), h("span", null, "0")),
    h("div", { clase: "zona", estilo: { height: `${alto}px` } }, pares.map((p) =>
      conGlobo(h("div", { clase: "banda" }, p.valor ? h("i", { estilo: { height: `${Math.max(2, (p.valor / limite) * 100)}%` } }) : null),
        () => [dia(p.dia), p.valor === null ? "Sin datos" : unidad(p.valor)]))),
    h("div", { clase: "pie", "aria-hidden": "true" }, h("span", null, dia(pares[0].dia)), h("span", null, dia(pares.at(-1).dia))));
}

export function linea(puntos, { nombre }) {
  const [ancho, alto, izq, der, arr, aba] = [innerWidth < 600 ? 350 : 520, 170, 52, 14, 12, 24];
  const tope = Math.max(...puntos.map((p) => p.ms));
  const escala = [250, 500, 1000, 2000, 5000, 10_000, 30_000, 60_000].find((n) => n >= tope) ?? tope;
  const [t0, t1] = [puntos[0].momento, puntos.at(-1).momento];
  const x = (t) => (t1 === t0 ? (izq + ancho - der) / 2 : izq + ((t - t0) / (t1 - t0)) * (ancho - izq - der));
  const y = (ms) => alto - aba - (ms / escala) * (alto - arr - aba);
  const cercano = (e, svg) => {
    const caja = svg.getBoundingClientRect();
    const px = ((e.clientX - caja.left) / caja.width) * ancho;
    return puntos.reduce((a, b) => (Math.abs(x(b.momento) - px) < Math.abs(x(a.momento) - px) ? b : a));
  };
  const guia = s("circle", { r: 5, clase: "guia", visibility: "hidden" });
  const svg = s("svg", { viewBox: `0 0 ${ancho} ${alto}`, clase: "linea", role: "img", "aria-label": `${nombre}: la última fue de ${duracion(puntos.at(-1).ms)} y la mayor, de ${duracion(tope)}.` },
    [0, escala / 2, escala].map((v) => [
      s("line", { x1: izq, x2: ancho - der, y1: y(v), y2: y(v), clase: "rejilla" }),
      s("text", { x: izq - 8, y: y(v) + 4, "text-anchor": "end" }, duracion(v).replace(/^0 ms$/, "0")),
    ]),
    s("text", { x: izq, y: alto - 5 }, dia(t0)), t1 - t0 > DIA && s("text", { x: ancho - der, y: alto - 5, "text-anchor": "end" }, dia(t1)),
    puntos.length > 1 && s("polyline", { points: puntos.map((p) => `${x(p.momento).toFixed(1)},${y(p.ms).toFixed(1)}`).join(" "), clase: "trazo" }),
    s("circle", { cx: x(t1), cy: y(puntos.at(-1).ms), r: 4.5, clase: "punto" }), guia);
  conGlobo(svg, (e) => {
    const p = cercano(e, svg);
    guia.setAttribute("cx", x(p.momento));
    guia.setAttribute("cy", y(p.ms));
    guia.setAttribute("visibility", "visible");
    return [duracion(p.ms), fechaHora(p.momento)];
  });
  svg.addEventListener("pointerleave", () => guia.setAttribute("visibility", "hidden"));
  return svg;
}

export function avance(puntos, { inicio, fin, nombre, hasta = null, final = null }) {
  const [ancho, alto, izq, der, arr, aba] = [300, 104, 38, 6, 8, 20];
  const x = (t) => izq + ((t - inicio) / (fin - inicio)) * (ancho - izq - der);
  const y = (v) => alto - aba - (v / 100) * (alto - arr - aba);
  const ultimo = puntos.at(-1);
  const pie = (t) => (fin - inicio > DIA ? dia(t) : hora(t));
  const guia = s("circle", { r: 4.5, clase: "guia", visibility: "hidden" });
  const svg = s("svg", { viewBox: `0 0 ${ancho} ${alto}`, clase: "linea", role: "img", "aria-label": `${nombre}: de ${numero(puntos[0].usado, 1)} % el ${fechaHora(puntos[0].momento)} a ${numero(ultimo.usado, 1)} % el ${fechaHora(ultimo.momento)}.` },
    [0, 50, 100].map((v) => [s("line", { x1: izq, x2: ancho - der, y1: y(v), y2: y(v), clase: "rejilla" }), s("text", { x: izq - 6, y: y(v) + 4, "text-anchor": "end" }, v === 0 ? "0" : `${v} %`)]),
    s("text", { x: izq, y: alto - 4 }, pie(inicio)), s("text", { x: ancho - der, y: alto - 4, "text-anchor": "end" }, pie(fin)),
    hasta && s("line", { x1: x(ultimo.momento), y1: y(ultimo.usado), x2: x(hasta), y2: y(final), clase: "estimado" }),
    puntos.length > 1 && s("polyline", { points: puntos.map((p) => `${x(p.momento).toFixed(1)},${y(p.usado).toFixed(1)}`).join(" "), clase: "trazo" }),
    s("circle", { cx: x(ultimo.momento), cy: y(ultimo.usado), r: 4, clase: "punto" }), guia);
  conGlobo(svg, (e) => {
    const caja = svg.getBoundingClientRect();
    const px = ((e.clientX - caja.left) / caja.width) * ancho;
    const p = puntos.reduce((a, b) => (Math.abs(x(b.momento) - px) < Math.abs(x(a.momento) - px) ? b : a));
    guia.setAttribute("cx", x(p.momento));
    guia.setAttribute("cy", y(p.usado));
    guia.setAttribute("visibility", "visible");
    return [`${numero(p.usado, 1)} % usado`, fechaHora(p.momento)];
  });
  svg.addEventListener("pointerleave", () => guia.setAttribute("visibility", "hidden"));
  return svg;
}

export const barras = (filas) => {
  const tope = Math.max(...filas.map((f) => f.valor));
  return h("ul", { clase: "barras" }, filas.map((f) => h("li", null, h("span", null, f.nombre),
    h("span", { clase: "via" }, h("i", { estilo: { width: `${Math.max(1, (f.valor / tope) * 100)}%` } })), h("b", null, f.texto))));
};
