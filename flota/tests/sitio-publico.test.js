'use strict';
// Archivos para buscadores (robots.txt y sitemap.xml con el origen configurado), página 404 en HTML
// para personas y JSON para la API, y caché de un día para recursos versionados con ?v=.
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

test('robots.txt, sitemap.xml, 404 en HTML y caché de recursos versionados', { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flota-sitio-'));
  const port = 3000 + Math.floor(Math.random() * 2000) + 4000;
  const base = 'http://localhost:' + port;
  const server = spawn(process.execPath, ['server.js'], {
    cwd: root, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NODE_ENV: 'development', PORT: String(port), APP_URL: base, EMAIL_ENABLED: '0', PAYMENT_MODE: 'disabled', DB_PATH: path.join(dir, 'flota.db') },
  });
  try {
    await new Promise((resolve, reject) => {
      server.stdout.on('data', d => { if (/escucha/.test(d)) resolve(); });
      server.on('exit', code => reject(new Error('El servidor terminó con código ' + code)));
    });

    const robots = await fetch(base + '/robots.txt');
    assert.equal(robots.status, 200);
    assert.match(robots.headers.get('content-type'), /text\/plain/);
    const textoRobots = await robots.text();
    assert.match(textoRobots, /Disallow: \/app/);
    assert.match(textoRobots, /Disallow: \/api\//);
    assert.ok(textoRobots.includes('Sitemap: ' + base + '/sitemap.xml'));

    const sitemap = await fetch(base + '/sitemap.xml');
    assert.equal(sitemap.status, 200);
    assert.match(sitemap.headers.get('content-type'), /application\/xml/);
    assert.ok((await sitemap.text()).includes('<loc>' + base + '/</loc>'));

    const pagina = await fetch(base + '/no-existe', { headers: { Accept: 'text/html' } });
    assert.equal(pagina.status, 404);
    assert.match(pagina.headers.get('content-type'), /text\/html/);
    const html = await pagina.text();
    assert.match(html, /Página no encontrada/);
    assert.doesNotMatch(html, /style="/, 'La CSP bloquea estilos en línea');

    const json = await fetch(base + '/no-existe', { headers: { Accept: 'application/json' } });
    assert.equal(json.status, 404);
    assert.match(json.headers.get('content-type'), /application\/json/);

    const api = await fetch(base + '/api/mercado/no-existe', { headers: { Accept: 'text/html' } });
    assert.match(api.headers.get('content-type'), /application\/json/, 'La API nunca responde HTML');

    const versionado = await fetch(base + '/js/mercado.js?v=1');
    assert.equal(versionado.headers.get('cache-control'), 'public, max-age=86400');
    const sinVersion = await fetch(base + '/js/mercado.js');
    assert.equal(sinVersion.headers.get('cache-control'), 'public, max-age=300');
  } finally {
    server.kill();
    await new Promise(r => setTimeout(r, 300));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
