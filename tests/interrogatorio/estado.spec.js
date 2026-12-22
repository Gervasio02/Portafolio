const { test, expect } = require('@playwright/test');

// El estado de las apps tiene que ser verdad: contestar con un error no es
// estar en línea, y reintentar tiene que partir de cero.

const conCors = (status) => ({ status, body: '{}', contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' } });

test('una app que contesta con error no figura en línea', async ({ page }) => {
  await page.route('**/*.azurecontainerapps.io/**', (ruta) => ruta.fulfill(conCors(ruta.request().url().includes('taskflow') ? 503 : 200)));
  await page.goto('/');
  await expect(page.locator('#bodeganet [data-estado]')).toHaveText('En línea');
  await expect(page.locator('#taskflow [data-estado]')).toHaveText('Sin respuesta por ahora');
  await page.goto('/estado/');
  await expect(page.locator('.estado-fila', { hasText: 'TaskFlow' })).toContainText('Sin respuesta');
  await expect(page.locator('#resumen')).toContainText('7 de 8 servicios responden');
});

test('una app sin CORS que contesta sigue figurando en línea', async ({ page }) => {
  await page.route('**/*.azurecontainerapps.io/**', (ruta) => ruta.fulfill({ status: 200, body: 'ok' }));
  await page.goto('/');
  await expect(page.locator('#taskflow [data-estado]')).toHaveText('En línea');
});

test('la pantalla de carga espera mientras la app contesta 503', async ({ page }) => {
  let intentos = 0;
  await page.route('**/api/health', (ruta) => ruta.fulfill(conCors(++intentos < 3 ? 503 : 200)));
  await page.route('https://taskflow-gervasio-std.*/', (ruta) => ruta.fulfill({ status: 200, contentType: 'text/html', body: '<h1>TaskFlow</h1>' }));
  await page.goto('/cargando/?app=taskflow');
  await page.waitForURL(/taskflow-gervasio-std/, { timeout: 15_000 });
  expect(intentos).toBe(3);
});

test('reintentar pone en marcha otra vez el contador', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await page.route('**/*.azurecontainerapps.io/**', (ruta) => ruta.abort());
  await page.goto('/cargando/?app=taskflow');
  // fastForward salta el tiempo sin dibujar cada cuadro intermedio.
  for (let i = 0; i < 60 && !(await page.locator('#reintentar').isVisible()); i += 1) await page.clock.fastForward(10_000);
  await page.locator('#reintentar').click();
  await expect(page.locator('#segundos')).toHaveText('0 s');
  await page.clock.runFor(3_000);
  await expect(page.locator('#segundos')).toHaveText(/^[23] s$/);
});

test('el catálogo se busca por problema y se limpia con un botón', async ({ page }) => {
  await page.route('**/*.azurecontainerapps.io/**', (ruta) => ruta.abort());
  await page.goto('/proyectos/');
  await expect(page.locator('#clear')).toBeHidden();
  await page.getByRole('searchbox', { name: 'Buscar' }).fill('cupones');
  await expect(page.locator('#projects article h2')).toHaveText('TiendaNova');
  await page.getByRole('button', { name: 'Limpiar filtros' }).click();
  await expect(page.locator('#projects article')).toHaveCount(12);
  await expect(page.locator('#clear')).toBeHidden();
});

test('un enlace directo al catálogo baja hasta la tarjeta', async ({ page }) => {
  await page.route('**/*.azurecontainerapps.io/**', (ruta) => ruta.abort());
  await page.goto('/proyectos/#docflow');
  await expect(page.locator('#docflow')).toBeInViewport();
});

test('el acento del tema claro llega a las páginas interiores', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('tema', 'claro'));
  await page.goto('/interrogatorio/');
  const { acento, fondo } = await page.evaluate(() => ({
    acento: getComputedStyle(document.body).getPropertyValue('--accent').trim(),
    fondo: getComputedStyle(document.querySelector('.case-panel')).backgroundColor,
  }));
  expect(acento).toBe('#6d28d9');
  expect(fondo).toBe('rgb(255, 255, 255)');
});
