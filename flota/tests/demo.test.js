// Modo demostración (FLOTA_DEMO=1): flota ficticia y entrada como invitado.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const net = require('node:net');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const origin = 'https://flota-demo.example';
const root = path.resolve(__dirname, '..');

async function iniciar(extra) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flota-demo-'));
  const listener = net.createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise((r) => listener.close(r));
  const server = spawn(process.execPath, ['server.js'], {
    cwd: root,
    env: { ...process.env, NODE_ENV: 'production', EMAIL_ENABLED: '0', APP_URL: origin, HOST: '127.0.0.1', PORT: String(port),
      DB_PATH: path.join(dir, 'flota.db'), TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '', ...extra },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(base + '/salud')).ok) break; } catch { /* aún no escucha */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  return { base, cerrar: () => { server.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test('modo demostración: flota ficticia y entrada como invitado', { timeout: 30000 }, async () => {
  const app = await iniciar({ FLOTA_DEMO: '1' });
  try {
    const publico = await (await fetch(app.base + '/api/publico')).json();
    assert.equal(publico.demo, true);
    const salud = await fetch(app.base + '/salud');
    assert.equal(salud.headers.get('cross-origin-resource-policy'), 'cross-origin');
    const entrar = await fetch(app.base + '/api/demo/entrar', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(entrar.status, 200);
    const cookie = entrar.headers.get('set-cookie').split(';')[0];
    const yo = await (await fetch(app.base + '/api/me', { headers: { cookie } })).json();
    assert.equal(yo.rol, 'editor');
    const vehiculos = await (await fetch(app.base + '/api/vehiculos', { headers: { cookie } })).json();
    const lista = vehiculos.rows;
    assert.equal(vehiculos.total, 10);
    assert.ok(lista.length >= 10, 'se siembran 10 vehículos');
    assert.ok(lista.every((v) => v.patente.startsWith('DEMO')), 'todas las patentes son ficticias');
  } finally {
    app.cerrar();
  }
});

test('sin FLOTA_DEMO no existe la entrada de invitado', { timeout: 30000 }, async () => {
  const app = await iniciar({ FLOTA_DEMO: '', TURNSTILE_SITE_KEY: '', NODE_ENV: 'development' });
  try {
    const publico = await (await fetch(app.base + '/api/publico')).json();
    assert.equal(publico.demo, false);
    const entrar = await fetch(app.base + '/api/demo/entrar', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: '{}' });
    assert.notEqual(entrar.status, 200);
  } finally {
    app.cerrar();
  }
});
