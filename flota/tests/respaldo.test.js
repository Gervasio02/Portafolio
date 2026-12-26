'use strict';
// Restauración de respaldos: la copia restaurada debe traer exactamente los mismos datos que la base original
// (flota, catálogo, cotizaciones, usuarios y soporte), no solo abrir como SQLite válido.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');
const { randomBytes, createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

function huella(archivo) {
  const db = new DatabaseSync(archivo, { readOnly: true });
  try {
    const tablas = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(t => t.name);
    return Object.fromEntries(tablas.map(t => {
      const filas = db.prepare(`SELECT * FROM "${t}" ORDER BY rowid`).all();
      return [t, filas.length + ':' + createHash('sha256').update(JSON.stringify(filas, (k, v) => typeof v === 'bigint' ? String(v) : v)).digest('hex')];
    }));
  } finally { db.close(); }
}

test('Un respaldo restaurado conserva flota, catálogo y una cotización ficticia conocida', { timeout: 120000 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flota-respaldo-'));
  try {
    const env = { ...process.env, NODE_ENV: 'development', PAYMENT_MODE: 'demo', EMAIL_ENABLED: '0', APP_URL: 'http://localhost:3999',
      DB_PATH: path.join(dir, 'flota.db'), BACKUP_ENCRYPTION_KEY: randomBytes(32).toString('base64') };
    const correr = (args) => spawnSync(process.execPath, args, { cwd: root, env, encoding: 'utf8', timeout: 90000 });
    const carga = correr(['src/market-seed.js']);
    assert.equal(carga.status, 0, carga.stderr);

    // Datos conocidos: una unidad de flota interna y una cotización con su oferta.
    const db = new DatabaseSync(env.DB_PATH);
    try {
      db.prepare("INSERT INTO vehiculos(patente,marca,modelo,anio) VALUES ('QATS99','Nissan','X-Trail',2019)").run();
      const pub = db.prepare('SELECT id, vendedor_id FROM publicaciones ORDER BY id LIMIT 1').get();
      const cliente = db.prepare("SELECT id FROM usuarios WHERE rol='lector' ORDER BY id LIMIT 1").get();
      assert.ok(pub && cliente, 'la carga de muestra debe crear publicaciones y clientes');
      db.prepare(`INSERT INTO solicitudes_arriendo(id,publicacion_id,cliente_id,vendedor_id,vehiculo,nombre,correo,telefono,comuna,desde,hasta,creado)
        VALUES ('SA-RESPALDO-QA',?,?,?,'Nissan X-Trail','Cliente ficticio','cliente@flota.example','+56900000000','Macul','2027-01-10','2027-01-13',?)`)
        .run(pub.id, cliente.id, pub.vendedor_id, Date.now());
    } finally { db.close(); }
    const original = huella(env.DB_PATH);

    const carpeta = path.join(dir, 'copias');
    const respaldo = correr(['src/backup.js', carpeta]);
    assert.equal(respaldo.status, 0, respaldo.stderr);
    const cifrado = path.join(carpeta, fs.readdirSync(carpeta).find(n => n.endsWith('.db.enc')));
    const destino = path.join(dir, 'restaurada.db');
    const restauracion = correr(['src/backup.js', '--restaurar', cifrado, destino]);
    assert.equal(restauracion.status, 0, restauracion.stderr);

    assert.deepEqual(huella(destino), original);
    const copia = new DatabaseSync(destino, { readOnly: true });
    try {
      assert.equal(copia.prepare("SELECT modelo FROM vehiculos WHERE patente='QATS99'").get().modelo, 'X-Trail');
      assert.equal(copia.prepare("SELECT comuna FROM solicitudes_arriendo WHERE id='SA-RESPALDO-QA'").get().comuna, 'Macul');
      assert.ok(copia.prepare('SELECT count(*) n FROM publicaciones').get().n > 0);
    } finally { copia.close(); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
