const { test, expect } = require('@playwright/test');
const path = require('node:path');

async function pedir(page, texto) {
  const entrada = page.locator('#asis-entrada');
  await entrada.fill(texto);
  await entrada.press('Enter');
}

test('lee secciones y solo navega a destinos conocidos', async ({ page }) => {
  await page.goto('/reservaya/#preguntame');
  await pedir(page, '¿Qué hay en esta página?');
  const tarea = page.locator('.asis-tarea').last();
  await expect(tarea).toContainText('ReservaYa');
  await tarea.getByRole('button', { name: 'ReservaYa', exact: true }).click();
  await expect(page.locator('#demo-title')).toBeFocused();
  await page.locator('.asis-abrir').click();
  await pedir(page, 'abre https://example.org/proyectos');
  await expect(page.locator('.asis-tarea')).toHaveCount(2);
  await expect(page).toHaveURL(/reservaya/);
  await pedir(page, 'llévame al catálogo');
  await expect(page).toHaveURL(/proyectos\/index.html$/);
});

test('prepara dos borradores editables sin enviar nada', async ({ page }) => {
  await page.goto('/#preguntame');
  await pedir(page, 'quiero comunicarme con Gervasio');
  const gmail = page.getByRole('link', { name: 'Abrir borrador en Gmail' });
  await expect(gmail).toBeVisible();
  const url = new URL(await gmail.getAttribute('href'));
  expect(url.origin).toBe('https://mail.google.com');
  expect(url.searchParams.get('to')).toBe('Gervasiot19@gmail.com');
  expect(url.searchParams.get('body')).toContain('coordinar el desarrollo de un proyecto');
  await page.getByRole('button', { name: 'Ofrecer trabajo' }).click();
  expect(new URL(await gmail.getAttribute('href')).searchParams.get('body')).toContain('entrevista');
  await expect(gmail).toHaveAttribute('data-no-contar', '');
  await expect(page.getByRole('link', { name: 'Usar otra aplicación' })).toHaveAttribute('href', /^mailto:/);
});

test('comparte stock, carrito y pedidos con TiendaNova y vuelve a validar el total', async ({ page }) => {
  await page.goto('/taskflow/#preguntame');
  await pedir(page, 'simula un pedido');
  await page.getByText('Abrir simulador en TiendaNova').click();
  const carrito = page.locator('.asis-pedido');
  const confirmar = carrito.getByText('Confirmar pedido de prueba');
  await expect(confirmar).toBeDisabled();
  await pedir(page, 'agrega dos cuadernos');
  await expect(carrito).toContainText('23.980');
  await pedir(page, 'quita 2 cuadernos');
  await expect(confirmar).toBeDisabled();
  const agregar = carrito.getByRole('button', { name: 'Agregar Lámpara Aura' });
  await agregar.click();
  await agregar.click();
  await expect(agregar).toBeDisabled();
  await expect(carrito).toContainText('69.980');
  await page.locator('#demo-body [data-control="remove-0"]').click();
  await confirmar.click();
  await expect(page.locator('.asis-mensajes')).toContainText('El carrito cambió');
  await expect(carrito).toContainText('34.990');
  await confirmar.click();
  await expect(page.locator('.asis-tarea').last()).toContainText('Pedido de prueba 1 confirmado');
  await page.locator('.asis-tarea').last().getByText('Ver pedido').click();
  await expect(page.locator('#demo-body')).toContainText('Pedidos (1)');
});

test('el formulario pide revisión y no trata un rechazo como aprendizaje', async ({ page }) => {
  // Sitio de producción simulado con los archivos locales. No sale tráfico real.
  const propuestas = [];
  await page.route('**/*', async ruta => {
    const url = new URL(ruta.request().url());
    if (url.hostname === 'gervasio.sbs') {
      const archivo = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
      return ruta.fulfill({ path: path.join(__dirname, '../../portal', archivo) });
    }
    if (url.pathname === '/api/asistente/preguntas') {
      propuestas.push(JSON.parse(ruta.request().postData()));
      return ruta.fulfill({ status: propuestas.length === 1 ? 422 : 204, headers: { 'access-control-allow-origin': '*' } });
    }
    return ruta.abort();
  });
  await page.goto('https://gervasio.sbs/taskflow/#preguntame');
  await page.getByText('Enseñarme', { exact: true }).click();
  await page.getByLabel('Pregunta propuesta').fill('¿Dónde veo los tableros?');
  await page.getByLabel('Respuesta propuesta').fill('Un texto de prueba');
  await page.getByText('Enviar a revisión').click();
  await expect(page.locator('.asis-aporte')).toContainText('Revise ambos campos');
  await page.getByLabel('Respuesta propuesta').fill('En TaskFlow.');
  await page.getByText('Enviar a revisión').click();
  await expect(page.locator('.asis-tarea')).toContainText('pendiente de revisión privada');
  expect(propuestas[1]).toEqual({ motivo: 'propuesta', pregunta: '¿Dónde veo los tableros?', respuesta: 'En TaskFlow.' });
});

for (const width of [320, 390, 1440]) {
  test('acciones sin desborde a ' + width + ' px', async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/tiendanova/#preguntame');
    for (const accion of ['Explorar página', 'Simular pedido', 'Contactar', 'Enseñarme']) {
      await page.locator('.asis-acciones').first().getByText(accion, { exact: true }).click();
      const ancho = await page.locator('.asis-mensajes').evaluate(el => el.scrollWidth - el.clientWidth);
      expect(ancho, accion).toBeLessThanOrEqual(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  });
}
