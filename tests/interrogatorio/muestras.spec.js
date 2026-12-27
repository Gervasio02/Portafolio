const { test, expect } = require('@playwright/test');
const { readdirSync, readFileSync } = require('node:fs');
const { join } = require('node:path');

// Muestras de herramientas privadas: datos inventados y ninguna conexión.
const muestras = ['cuadra', 'sereno', 'empleo'];

for (const id of muestras) {
  test(`la muestra ${id} corre sola, cabe en la pantalla y vuelve al portafolio`, async ({ page }) => {
    const externas = [];
    const errores = [];
    page.on('request', (r) => {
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
  const raiz = join(__dirname, '..', '..', 'portal');
  for (const id of muestras) {
    const politica = readFileSync(join(raiz, id, 'index.html'), 'utf8').match(/default-src[^"]*/)[0];
    expect(politica, id).toMatch(/default-src '(none|self)'/);
    expect(politica, id).not.toMatch(/https?:|unsafe|\*/);
    for (const archivo of readdirSync(join(raiz, id), { recursive: true })) {
      if (!/\.(html|js|css|json|svg)$/.test(archivo)) continue;
      const texto = readFileSync(join(raiz, id, archivo), 'utf8');
      expect(texto, `${id}/${archivo}`).not.toMatch(
        /@gmail|C:[\\/]+Users|\bvm-|\b100\.\d+\.\d+\.\d+\b|azurecontainerapps|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i,
      );
    }
  }
});
