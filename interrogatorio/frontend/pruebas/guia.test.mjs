import assert from "node:assert/strict";
import { test } from "node:test";
import {
  avanzar,
  hechosJugador,
  JUGADOR,
  leerGuia,
  OBSERVADOR,
  pasoActual,
} from "../src/pasos.ts";

const partida = (cambios = {}) => ({
  history: [],
  discarded: [],
  finished: false,
  case: {
    physical_total: 3,
    suspects: [{ id: 0 }, { id: 1 }, { id: 2 }],
    clues: [
      { id: 0, kind: "fisica", value: "roja" },
      { id: 1, kind: "fisica", value: "derecha" },
      { id: 2, kind: "fisica", value: "suela lisa" },
      { id: 3, kind: "testimonio", value: null },
    ],
  },
  ...cambios,
});
const tema = (suspect_id, topic) => ({ suspect_id, topic, clue_id: null });
const muestra = (suspect_id, clue_id) => ({ suspect_id, topic: null, clue_id });
const paso = (p, memoria = {}) =>
  JUGADOR[pasoActual(JUGADOR, hechosJugador(p, memoria))]?.id ?? "fin";

test("la guía del jugador avanza con cada acción, de la prueba a la acusación", () => {
  const history = [];
  const memoria = {};
  const p = partida({ history });
  assert.equal(paso(p, memoria), "mirar");
  memoria.miro = true;
  assert.equal(paso(p, memoria), "coartada");
  history.push(tema(0, "coartada"));
  assert.equal(paso(p, memoria), "testigo");
  history.push(tema(1, "testigo"));
  assert.equal(paso(p, memoria), "mostrar");
  history.push(muestra(0, 0));
  assert.equal(paso(p, memoria), "contrastar");
  p.discarded = [0];
  assert.equal(paso(p, memoria), "completar");
  history.push(muestra(1, 0), muestra(1, 1));
  assert.equal(paso(p, memoria), "completar");
  history.push(muestra(1, 2));
  assert.equal(paso(p, memoria), "acusar");
  p.finished = true;
  assert.equal(paso(p, memoria), "fin");
});

test("mostrar un testimonio no cuenta como mostrar una prueba física", () => {
  const history = [tema(0, "coartada"), tema(1, "testigo"), muestra(0, 3)];
  assert.equal(paso(partida({ history }), { miro: true }), "mostrar");
});

test("tres pruebas repartidas entre personas no completan a nadie", () => {
  const history = [
    tema(0, "coartada"),
    tema(1, "testigo"),
    muestra(0, 0),
    muestra(1, 1),
    muestra(2, 2),
  ];
  assert.equal(paso(partida({ history }), { comparo: true }), "completar");
});

test("la guía no filtra la solución: da igual si las respuestas calzan o no", () => {
  const con = (value) =>
    partida({
      history: [0, 1, 2].map((c) => ({
        ...muestra(1, c),
        facts: [{ value, status: "cotejado" }],
      })),
    });
  assert.deepEqual(hechosJugador(con("roja"), {}), hechosJugador(con("azul"), {}));
});

test("el panel avanza en orden y no salta pasos", () => {
  assert.deepEqual(avanzar(OBSERVADOR, [], "expedientes"), []);
  let hechos = [];
  for (const p of OBSERVADOR) hechos = avanzar(OBSERVADOR, hechos, p.id);
  assert.equal(pasoActual(OBSERVADOR, hechos), OBSERVADOR.length);
});

test("lo guardado sobrevive a una recarga y lo dañado no rompe la página", () => {
  const guia = {
    jugador: { estado: "pausada", caso: 7, miro: true },
    observador: { estado: "activa", hechos: ["resumen"] },
  };
  assert.deepEqual(leerGuia(JSON.stringify(guia)), guia);
  for (const texto of [null, "", "{", "3", '{"observador":{"hechos":5}}'])
    assert.deepEqual(leerGuia(texto).observador.hechos, []);
});

test("cada recorrido tiene entre 4 y 7 pasos con instrucción, motivo y control", () => {
  for (const pasos of [JUGADOR, OBSERVADOR]) {
    assert.ok(pasos.length >= 4 && pasos.length <= 7);
    for (const p of pasos) assert.ok(p.titulo && p.hacer && p.porque && p.foco, p.id);
  }
});
