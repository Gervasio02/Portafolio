'use strict';
// Catálogo con muchas publicaciones: búsqueda y filtros se aplican sobre todo el inventario (sin un tope previo
// de 300 que dejaba fuera las fichas antiguas) y las unidades del mismo modelo traen lo que las distingue.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

test('La búsqueda encuentra fichas antiguas aunque haya más de 300 publicaciones', { timeout: 120000 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flota-catalogo-'));
  const dbPath = path.join(dir, 'flota.db');
  try {
    const env = { ...process.env, NODE_ENV: 'development', PAYMENT_MODE: 'demo', EMAIL_ENABLED: '0', APP_URL: 'http://localhost:3999', DB_PATH: dbPath };
    const carga = spawnSync(process.execPath, ['src/market-seed.js'], { cwd: root, env, encoding: 'utf8', timeout: 90000 });
    assert.equal(carga.status, 0, carga.stderr);

    const raw = new DatabaseSync(dbPath);
    try {
      const cols = raw.prepare('PRAGMA table_info(publicaciones)').all().map(c => c.name).filter(c => c !== 'id');
      const copiar = (patente, modelo, transmision) => raw.prepare(`INSERT INTO publicaciones(${cols.join(',')})
        SELECT ${cols.map(c => c === 'patente' || c === 'modelo' || c === 'transmision' ? '?' : c).join(',')} FROM publicaciones WHERE id=(SELECT min(id) FROM publicaciones WHERE modelo='Hilux')`)
        .run(...cols.filter(c => ['patente','modelo','transmision'].includes(c)).map(c => ({ patente, modelo, transmision })[c]));
      // Ficha antigua con modelo único y dos unidades extra de Hilux (una igual, otra automática).
      copiar('QAAN01', 'Antigua Especial', 'Manual');
      copiar('QAHL01', 'Hilux', 'Manual');
      copiar('QAHL02', 'Hilux', 'Automática');
      for (let i = 0; i < 320; i++) copiar('QR' + String(i).padStart(4, '0'), 'Relleno ' + i, 'Manual');
    } finally { raw.close(); }

    process.env.DB_PATH = dbPath;
    const db = require(path.join(root, 'src/db')).open();
    try {
      const market = require(path.join(root, 'src/market'));
      market.init(db);
      assert.ok(db.prepare('SELECT count(*) n FROM publicaciones WHERE publicado=1').get().n > 330);

      const antigua = market.catalog(db, { tipo: 'arriendo', q: 'antigua especial' }).vehiculos;
      assert.equal(antigua.length, 1);
      assert.equal(antigua[0].modelo, 'Antigua Especial');

      const hilux = market.catalog(db, { tipo: 'arriendo', q: 'hilux' }).vehiculos;
      assert.equal(hilux.length, 1);
      assert.equal(hilux[0].opciones.length, 3);
      assert.deepEqual(hilux[0].opciones.map(o => o.transmision).sort(), ['Automática', 'Manual', 'Manual']);
      for (const opcion of hilux[0].opciones) {
        assert.equal(opcion.patente, undefined);
        assert.equal(opcion.vin, undefined);
      }
      assert.equal(JSON.stringify(hilux).includes('QAHL0'), false, 'la patente no debe salir en el catálogo público');
    } finally { db.close(); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
