const { test, expect } = require('@playwright/test');
const { readdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

// Muestras de herramientas privadas: datos inventados y ninguna conexión. Sereno es la
// excepción: mide en vivo las apps publicadas, y solo puede hablar con ellas.
const muestras = ['cuadra', 'sereno', 'empleo'];
const raiz = join(__dirname, '..', '..', 'portal');
// apps.js se ejecuta tal cual, para leer el mismo registro que usa el portal.
const ventana = {};
runInNewContext(readFileSync(join(raiz, 'apps.js'), 'utf8'), { window: ventana, globalThis: ventana, self: ventana, URL, Object });
const [listado] = Object.values(ventana);
const origenes = [...new Set(Object.values(listado.apps).map((a) => new URL(a.salud).origin))].sort();
const DE_AZURE = /^https:\/\/[^/]+\.azurecontainerapps\.io\//;

/** Responde por las apps para no depender de internet ni despertarlas. */
async function apps(page, estado = 200) {
  const pedidas = new Set();
  await page.route(DE_AZURE, (ruta) => {
    const url = new URL(ruta.request().url());
    pedidas.add(url.origin);
    const cuerpo = url.pathname.startsWith('/api/publico/') ? { dias: 30, servicios: {} } : { estado: 'ok' };
    return ruta.fulfill({ status: estado, json: cuerpo, headers: { 'access-control-allow-origin': '*' } });
  });
  return pedidas;
}

for (const id of muestras) {
  test(`la muestra ${id} corre sola, cabe en la pantalla y vuelve al portafolio`, async ({ page }) => {
    const externas = [];
    const errores = [];
    await apps(page);
    page.on('request', (r) => {
      if (id === 'sereno' && origenes.includes(new URL(r.url()).origin)) return;
      if (!/^(http:\/\/(localhost|127\.0\.0\.1)|data:|blob:)/.test(r.url())) externas.push(r.url());
    });
    page.on('console', (m) => m.type() === 'error' && errores.push(m.text()));
    page.on('pageerror', (e) => errores.push(e.message));
    for (const width of [1440, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/${id}/`);
      await expect(page.locator('h1').first()).toBeVisible();
      const ancho = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(ancho, `desborde en ${width}px`).toBeLessThanOrEqual(width);
    }
    await expect(page.locator('body')).toContainText(/inventad/);
    expect(externas).toEqual([]);
    expect(errores).toEqual([]);
    await page.getByRole('link', { name: /portafolio/i }).first().click();
    await expect(page).toHaveURL(/\/(index\.html)?$/);
    await expect(page.locator('#hola')).toBeVisible();
  });
}

test('las muestras no traen datos reales ni pueden conectarse', () => {
  for (const id of muestras) {
    let politica = readFileSync(join(raiz, id, 'index.html'), 'utf8').match(/default-src[^"]*/)[0];
    if (id === 'sereno') {
      const conexiones = politica.match(/connect-src ([^;]*)/)[1].split(' ');
      expect(conexiones[0]).toBe("'self'");
      expect(conexiones.slice(1).sort(), 'Sereno mide todas las apps de apps.js y nada más').toEqual(origenes);
      politica = politica.replace(/connect-src [^;]*/, '');
    }
    expect(politica, id).toMatch(/default-src '(none|self)'/);
    expect(politica, id).not.toMatch(/https?:|unsafe|\*/);
    for (const archivo of readdirSync(join(raiz, id), { recursive: true })) {
      if (!/\.(html|js|css|json|svg)$/.test(archivo)) continue;
      let texto = readFileSync(join(raiz, id, archivo), 'utf8');
      if (id === 'sereno') for (const origen of origenes) texto = texto.replaceAll(origen, '');
      expect(texto, `${id}/${archivo}`).not.toMatch(
        /@gmail|C:[\\/]+Users|\bvm-|\b100\.\d+\.\d+\.\d+\b|azurecontainerapps|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i,
      );
    }
  }
});

test('la muestra de Sereno muestra el estado que mide, no uno inventado', async ({ page }) => {
  const pedidas = await apps(page);
  await page.goto('/sereno/');
  await expect(page.locator('body')).toContainText('Encendida', { timeout: 20_000 });
  await expect(page.locator('body')).not.toContainText('Durmiendo');
  await expect.poll(() => [...pedidas].sort()).toEqual(origenes);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  await apps(page, 500);
  await page.reload();
  await expect(page.locator('body')).toContainText('Responde con error', { timeout: 20_000 });
  await expect(page.locator('body')).not.toContainText('Encendida');
});

test('los buscadores encuentran la ficha de cada muestra, no la muestra', () => {
  const mapa = readFileSync(join(raiz, 'sitemap.xml'), 'utf8');
  for (const id of muestras) {
    const portada = readFileSync(join(raiz, id, 'index.html'), 'utf8');
    expect(portada, id).toMatch(/<meta name="robots" content="noindex">/);
    expect(mapa, id).not.toContain(`gervasio.sbs/${id}/`);
    expect(mapa, id).toContain(`gervasio.sbs/casos/${id}/`);
  }
});
