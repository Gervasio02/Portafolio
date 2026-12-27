'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { EventEmitter } = require('node:events');
const salud = require('../src/soporte-salud');

function entorno(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.parse('2026-12-16T12:00:00Z') });
  salud.init(db);
  salud.init(db);
  function responder(statusCode, url) {
    const res = new EventEmitter();
    res.statusCode = statusCode;
    salud.observar(db, { ruta: new URL(url, 'http://localhost').pathname }, res);
    res.emit('finish');
  }
  return { db, responder, resumen: () => salud.resumen(db) };
}

test('Soporte agrupa errores por área, estado y cuarto de hora sin almacenar datos privados', t => {
  const { db, responder, resumen } = entorno(t);
  responder(200, '/salud');
  responder(200, '/api/admin/soporte?filtro=test');
  responder(403, '/api/me');
  responder(200, '/');
  responder(500, '/api/mercado/pedidos/CF-privado?correo=privado');
  responder(500, '/api/mercado/pedidos/CF-privado?token=privado');
  responder(503, '/api/mercado/pedidos/CF-privado');
  responder(500, '/api/mercado/catalogo');
  const salida = resumen();
  assert.equal(salida.casos.length, 3);
  assert.ok(salida.casos.some(c => c.detalle.includes('2 respuestas')));
  assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM soporte_fallas').all()), /privado/);
  assert.equal(salida.metricas['Tráfico · 24 h']['Respuestas HTTP'], 6);
  assert.equal(salida.metricas['Tráfico · 24 h']['Errores 4xx'], 1);
  assert.equal(salida.metricas['Tráfico · 24 h']['Errores 5xx'], 4);
  t.mock.timers.tick(60_000);
  assert.deepEqual(resumen().metricas['Tráfico · 24 h'], salida.metricas['Tráfico · 24 h']);
  for (let i = 0; i < 14; i++) t.mock.timers.tick(60_000);
  responder(500, '/api/mercado/catalogo');
  assert.equal(resumen().casos.length, 4);
});

test('Soporte infiere interrupciones tras reanudar el monitor y descarta métricas de tráfico antiguas', t => {
  const { db, responder, resumen } = entorno(t);
  responder(503, '/salud');
  t.mock.timers.tick(60_000);
  db.exec('UPDATE soporte_pulso SET ultimo=ultimo-300000; UPDATE soporte_trafico SET minuto=minuto-1440');
  t.mock.timers.tick(60_000);
  assert.equal(resumen().metricas['Tráfico · 24 h']['Respuestas HTTP'], 0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM soporte_trafico').get().n, 0);
  assert.equal(resumen().casos.length, 2);
  assert.match(resumen().casos[0].detalle, /360 s sin señal interna/);
  t.mock.timers.tick(60_000);
  assert.equal(resumen().casos.length, 2);
});
