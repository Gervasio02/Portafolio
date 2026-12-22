// Levanta la app en un puerto libre, con una base temporal, para las pruebas.
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const net = require('node:net');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const origin = 'https://flota-demo.example';
const root = path.resolve(__dirname, '..');

async function iniciar(extra, argumentos = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flota-demo-'));
  const listener = net.createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  await new Promise((r) => listener.close(r));
  const server = spawn(process.execPath, [...argumentos, 'server.js'], {
    cwd: root,
    env: { ...process.env, NODE_ENV: 'production', EMAIL_ENABLED: '0', APP_URL: origin, HOST: '127.0.0.1', TRUST_PROXY: '1', PORT: String(port),
      DB_PATH: path.join(dir, 'flota.db'), TURNSTILE_SITE_KEY: '', TURNSTILE_SECRET_KEY: '', ...extra },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let errores = '';
  server.stderr.on('data', (d) => { errores += d; });
  const cerrado = once(server, 'close');
  const base = `http://127.0.0.1:${port}`;
  let lista = false;
  for (let i = 0; i < 300 && !lista && server.exitCode === null; i++) {
    try { lista = (await fetch(base + '/salud')).ok; } catch { /* aún no escucha */ }
    if (!lista) await new Promise((r) => setTimeout(r, 100));
  }
  if (!lista) { server.kill(); throw new Error('El servidor no respondió: ' + errores); }
  return {
    base, dir, errores: () => errores,
    cerrar: async () => { server.kill(); await cerrado; fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }); },
  };
}

// Un visitante con su propia cookie y, salvo que se indique, su propia dirección. `pedir` devuelve { status, datos, cabeceras }.
let siguiente = 0;
function visitante(app, ip = `200.1.${++siguiente >> 8}.${siguiente & 255}`) {
  let cookie = '';
  async function pedir(metodo, ruta, cuerpo, headers = {}) {
    const res = await fetch(app.base + ruta, {
      method: metodo, redirect: 'manual',
      headers: { 'X-Forwarded-For': ip, ...(metodo !== 'GET' && { Origin: origin }), ...(cuerpo !== undefined && { 'Content-Type': typeof cuerpo === 'string' ? 'text/csv' : 'application/json' }), ...(cookie && { cookie }), ...headers },
      body: cuerpo === undefined ? undefined : typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
    });
    const nueva = res.headers.get('set-cookie');
    if (nueva) cookie = nueva.split(';')[0];
    const texto = await res.text();
    let datos = texto;
    try { datos = JSON.parse(texto); } catch { /* CSV o HTML */ }
    return { status: res.status, datos, cabeceras: res.headers };
  }
  return { pedir, entrar: (cuerpo = {}) => pedir('POST', '/api/demo/entrar', cuerpo) };
}

module.exports = { iniciar, visitante, origin };
