const { test, expect } = require('@playwright/test');

const boton = (page, name) => page.getByRole('button', { name, exact: true });
const familia = (page, nombre) => boton(page, nombre).click();
const laboratorio = '/laboratorio-ia/';

test.beforeEach(async ({ page }) => {
  await page.route('https://**/*', ruta => ruta.abort());
  page.on('pageerror', error => { throw error; });
});

test('la portada no solicita el laboratorio y el catálogo lo abre sin servicios externos', async ({ page }) => {
  const pedidos = [];
  page.on('request', r => pedidos.push(r.url()));
  await page.goto('/');
  await expect(page.locator('a[href*="laboratorio-ia"]')).toHaveCount(1);
  await page.goto('/proyectos/');
  await page.locator('#search').fill('algoritmos');
  expect(pedidos.filter(url => url.includes(laboratorio))).toEqual([]);
  await page.locator('#laboratorio-ia').getByText('Probar demo').click();
  await expect(page.locator('h1')).toHaveText('Laboratorio de IA');
  await expect(page.locator('#resultados-ruta button')).toHaveCount(3);
});

test('la bodega permite comparar, editar con teclado, mover ambos extremos y reiniciar', async ({ page }) => {
  await page.goto(laboratorio);
  const botones = page.locator('#resultados-ruta button');
  await expect(botones).toHaveText([/14 pasos/, /14 pasos/, /20 pasos/]);
  await botones.first().click();
  await boton(page, 'Volver al inicio').click();
  await expect(page.locator('#r-lectura')).toContainText('0 exploradas');
  await boton(page, 'Paso siguiente').click();
  await expect(page.locator('#r-lectura')).toContainText('1 exploradas');
  await boton(page, 'Paso anterior').click();
  await boton(page, 'Ver final').click();
  await boton(page, 'Limpiar').click();
  await boton(page, 'Origen').click();
  const c = page.getByRole('gridcell');
  await c.first().click();
  await boton(page, 'Obstáculo').click();
  await c.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(c.nth(1)).toBeFocused();
  await page.keyboard.press('Space');
  await c.nth(11).click();
  await expect(page.locator('#r-estado')).toContainText('Sin salida');
  await boton(page, 'Destino').click();
  await c.first().click();
  await expect(botones).toHaveText([/0 pasos/, /0 pasos/, /0 pasos/]);
  await boton(page, 'Reiniciar').click();
  await boton(page, 'Buscar ruta').click();
  await familia(page, 'Voraces');
  await boton(page, 'Bodega').click();
  await expect(botones.last()).toHaveAttribute('aria-pressed', 'true');
  await expect(botones.last()).toContainText('20 pasos');
  await boton(page, 'Muros al azar').click();
  await boton(page, 'Limpiar').click();
  await expect(page.locator('#rejilla .muro')).toHaveCount(0);
});

test('lista, entrada manual y ordenamientos paso a paso', async ({ page }) => {
  await page.goto(laboratorio);
  await boton(page, 'Lista').click();
  const r = page.locator('#busquedas');
  await boton(page, 'Duplicados').click();
  await expect(r).toContainText('índice 1');
  await expect(r).toContainText('índice 2');
  await boton(page, 'Desordenada').click();
  await expect(r).toContainText('Requiere una lista ordenada');
  await boton(page, 'Vacía').click();
  await expect(r).toContainText('0 comparaciones');
  await boton(page, 'Ausente').click();
  await expect(r).toContainText('Ausente');
  await page.locator('#datos').fill('1, 8, 16');
  await page.locator('#objetivo').fill('16');
  await boton(page, 'Comparar').click();
  await expect(r).toContainText('índice 2');
  await familia(page, 'Ordenamiento');
  await expect(page.locator('#ordenamientos article').nth(1)).toContainText('Alteró los empates');
  await boton(page, 'Volver al inicio').click();
  await expect(page.locator('#ordenamientos')).toContainText('0 comparaciones');
  await boton(page, 'Paso siguiente').click();
  await expect(page.locator('#ordenamientos')).toContainText('Comparo');
  for (const conjunto of ['Ordenado', 'Invertido']) {
    await page.locator('#conjunto').selectOption(conjunto);
    await boton(page, 'Volver a medir').click();
    await expect(page.locator('#ordenamientos article')).toHaveCount(3);
  }
  await boton(page, 'Reiniciar').click();
});

test('la misma agenda cambia de objetivo y la mochila responde al presupuesto', async ({ page }) => {
  await page.goto(laboratorio);
  await familia(page, 'Voraces');
  const seleccionado = page.locator('#planes .activo');
  await expect(seleccionado).toContainText('2 reservas · $24.000');
  await boton(page, 'Más ingresos').click();
  await expect(seleccionado).toContainText('1 reserva · $35.000');
  await boton(page, 'Más reservas').click();
  await page.locator('#jornada').selectOption('Día completo');
  await familia(page, 'Programación dinámica');
  await expect(page.locator('#jornada')).toHaveValue('Día completo');
  await boton(page, 'Reiniciar').click();
  await boton(page, 'Presupuesto').click();
  await expect(page.locator('#mochila')).toContainText('17 puntos');
  await page.locator('#credito').press('Home');
  await expect(page.locator('#mochila')).toContainText('0 puntos');
  await boton(page, 'Reiniciar').click();
  await expect(page.locator('#saldo')).toHaveText('10');
});

test('gato reproduce el análisis, cancela, reinicia y respeta finales y turnos', async ({ page }) => {
  await page.goto(laboratorio);
  await familia(page, 'Probabilísticos');
  const posicion = page.locator('#posicion');
  const comparar = page.locator('#comparar');
  await posicion.selectOption('Amenaza a bloquear');
  await page.locator('#total').fill('3000');
  await page.locator('#semilla').fill('42');
  await comparar.click();
  await expect(page.locator('#avance')).toContainText('Turno de O');
  await expect(page.locator('#avance')).toContainText('MCTS elige 3');
  const tablas = page.locator('#estadisticas');
  const datos = await tablas.innerText();
  await comparar.click();
  await expect(tablas).toHaveText(datos, { useInnerText: true });
  await boton(page, 'Juega por mí').click();
  await expect(page.locator('#gato button').nth(2)).toHaveText('O');
  await posicion.selectOption('Empate a una jugada');
  await page.locator('#gato button').last().click();
  await expect(page.locator('#g-estado')).toHaveText('Empate.');
  await posicion.selectOption('Partida ganada');
  await expect(comparar).toBeDisabled();
  await boton(page, 'Nueva partida').click();
  await page.locator('#total').fill('100000');
  await comparar.click();
  await boton(page, 'Cancelar').click();
  await expect(page.locator('#avance')).toContainText('cancelada');
  await comparar.click();
  await boton(page, 'Nueva partida').click();
  await expect(tablas).toBeEmpty();
  await expect(page.locator('#cancelar')).toBeDisabled();
  await page.locator('#rival').selectOption('Azar');
  await boton(page, 'Que empiece la máquina').click();
  await expect(page.locator('#gato [data-v=X]')).toHaveCount(1);
  await page.locator('#total').fill('90');
  await page.locator('#rival').selectOption('Monte Carlo');
  await page.locator('#gato button:enabled').first().click();
  await expect(page.locator('#gato [data-v=X]')).toHaveCount(2);
});

for (const width of [320, 390, 1440]) {
  test('cinco familias sin desborde y con movimiento reducido a ' + width + ' px', async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(laboratorio);
    if (width === 390) await page.locator('.boton-tema').click();
    for (const nombre of ['Búsqueda', 'Lista', 'Ordenamiento', 'Voraces', 'Programación dinámica', 'Presupuesto', 'Probabilísticos']) {
      await boton(page, nombre).click();
      if (nombre === 'Probabilísticos') {
        await boton(page, 'Comparar jugadas').click();
        await expect(page.locator('#estadisticas table')).toHaveCount(2);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth), nombre).toBeLessThanOrEqual(width);
    }
  });
}

test('en móvil un toque edita una sola celda y salir de la sección detiene el cálculo', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  try {
    await page.goto(laboratorio);
    await boton(page, 'Limpiar').tap();
    const celda = page.getByRole('gridcell').nth(20);
    await celda.tap();
    await expect(page.locator('#rejilla .muro')).toHaveCount(1);
    await celda.tap();
    await expect(page.locator('#rejilla .muro')).toHaveCount(0);
    await boton(page, 'Probabilísticos').tap();
    await page.locator('#total').fill('100000');
    await page.locator('#comparar').tap();
    await expect(page.locator('#cancelar')).toBeEnabled();
    await boton(page, 'Voraces').tap();
    await boton(page, 'Probabilísticos').tap();
    await expect(page.locator('#avance')).toContainText('cancelada');
    await expect(page.locator('#cancelar')).toBeDisabled();
    await expect(page.locator('#estadisticas')).toBeEmpty();
  } finally {
    await page.close();
  }
});
