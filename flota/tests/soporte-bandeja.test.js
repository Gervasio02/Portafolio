'use strict';
// Bandeja de soporte con volumen: paginación en el servidor, historial por caso y retención.
const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const auth = require('../src/auth');
const accounts = require('../src/accounts');
const market = require('../src/market');
const soporte = require('../src/soporte');

test('La bandeja pagina en el servidor y no carga el historial completo', () => {
  const db = new DatabaseSync(':memory:');
  auth.initAuth(db); accounts.init(db); market.init(db); soporte.init(db);
  db.prepare("INSERT INTO usuarios(usuario,nombre,rol,password_hash,email,email_verificado) VALUES ('admin','Admin','admin','x','a@flota.example',1)").run();
  const admin = { id: 1, usuario: 'admin', rol: 'admin' };
  const ahora = new Date().toISOString();
  const caso = db.prepare("INSERT INTO soporte_casos(cliente,tipo,origen,detalle,fecha,prioridad,autor) VALUES (NULL,?,?,?,?,?, 'admin')");
  const nota = db.prepare("INSERT INTO soporte_historial(caso,fecha,autor,estado,prioridad,responsable,nota) VALUES (?,?, 'admin',?, 'media','admin','Seguimiento')");
  db.exec('BEGIN');
  for (let i = 1; i <= 600; i++) {
    caso.run(i % 3 ? 'quejas' : 'cotizaciones', 'Folio SA-' + i, 'Detalle del caso número ' + i, ahora, i % 2 ? 'alta' : 'baja');
    for (let k = 0; k < 20; k++) nota.run('RC-' + i, ahora, k === 19 && i % 4 === 0 ? 'cerrado' : 'en_revision');
  }
  db.exec('COMMIT');

  const p = soporte.resumen(db, admin, { pagina: '3', tipo: 'quejas', estado: 'pendientes' });
  assert.equal(p.porPagina, 25);
  assert.equal(p.casos.length, 25);
  assert.equal(p.pagina, 3);
  assert.ok(p.casos.every(c => c.tipo === 'quejas' && c.estado !== 'cerrado' && c.historial === undefined));
  assert.equal(p.total, p.conteos.quejas.abierto + p.conteos.quejas.en_revision);
  assert.equal(p.totales.cerrados, 150);
  // Página fuera de rango y filtros inválidos se corrigen en vez de fallar.
  const fuera = soporte.resumen(db, admin, { pagina: '9999', tipo: '__proto__', estado: 'x' });
  assert.equal(fuera.pagina, fuera.paginas - 1);
  assert.equal(soporte.resumen(db, admin, { buscar: 'numero 77' }).casos[0].id, 'RC-77');

  const ficha = soporte.caso(db, admin, 'RC-8');
  assert.equal(ficha.historial.length, 21); // registro + 20 gestiones, solo de ese caso
  assert.equal(ficha.estado, 'cerrado');
  assert.throws(() => soporte.caso(db, admin, 'RC-0'), e => e.status === 404);
  assert.throws(() => soporte.resumen(db, { id: 2, usuario: 'c', rol: 'lector' }), e => e.status === 403);
  db.close();
});

test('Los fallos de correo y caídas se eliminan después de 90 días', () => {
  const db = new DatabaseSync(':memory:');
  auth.initAuth(db); accounts.init(db); market.init(db); soporte.init(db);
  const admin = { id: 1, usuario: 'admin', rol: 'admin' };
  const viejo = new Date(Date.now() - 91 * 86400000).toISOString(), reciente = new Date().toISOString();
  const smtp = db.prepare("INSERT INTO soporte_smtp(fecha,plantilla,resultado,causa) VALUES (?, 'recuperar', 'fallido', 'Sin conexión')");
  smtp.run(viejo); smtp.run(reciente);
  db.prepare("INSERT INTO soporte_historial(caso,fecha,autor,estado,prioridad,responsable,nota) VALUES ('smtp-1',?, 'admin','en_revision','media','','x')").run(viejo);
  soporte.resumen(db, admin);
  assert.deepEqual(db.prepare('SELECT fecha FROM soporte_smtp').all().map(r => r.fecha), [reciente]);
  assert.equal(db.prepare("SELECT count(*) n FROM soporte_historial WHERE caso='smtp-1'").get().n, 0);
  db.close();
});

test('Un caso en proceso en una copia no bloquea el mismo caso en otra', async t => {
  const fuentes = require('../src/soporte-fuentes');
  const abrir = () => {
    const db = require('../src/db').open(':memory:');
    t.after(() => db.close());
    auth.initAuth(db); accounts.init(db); market.init(db); soporte.init(db);
    require('../src/demo-datos').sembrar(db);
    return db;
  };
  const admin = { id: 1, usuario: 'administrador', rol: 'admin' };
  const a = abrir(), b = abrir();
  const caso = soporte.resumen(a, admin).casos.find(c => c.acciones.includes('reintentar'));
  const enB = soporte.resumen(b, admin).casos.find(c => c.id === caso.id);
  let terminar;
  t.mock.method(fuentes, 'ejecutar', db => db === a ? new Promise(r => { terminar = r; }) : { estado: 'enviada' });
  const pedir = (db, c) => soporte.guardar(db, admin, { accion: 'reintentar', id: c.id, revision: c.revision });
  const pendiente = pedir(a, caso);
  await assert.rejects(pedir(a, caso), e => e.status === 409);
  assert.equal((await pedir(b, enB)).estado, 'enviada');
  terminar({ estado: 'enviada' });
  assert.equal((await pendiente).estado, 'enviada');
});
