import { expect, test } from '@playwright/test';

const LAMINAS = [
  '/', '/comparar?ejemplo=fin-de-mes', '/comparar?ejemplo=tasa-alta', '/comparar?ejemplo=cuota-negativa',
  '/comparar?monto=99999999&cuotas=500', '/comparar?decimales=si&monto=9999999,99',
  '/romper', '/romper?error=sin-ajuste', '/gradual?quien=ambos&falla=arrastre', '/diagnostico', '/bitacora', '/no-existe',
];

for (const width of [1440, 390, 320]) {
  test(`a ${width} px nada se desborda ni queda chico para el dedo`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const ruta of LAMINAS) {
      await page.goto(ruta);
      await page.evaluate(() => {
        document.querySelectorAll('details').forEach((nodo) => { nodo.open = true; });
        return document.fonts.ready;
      });
      const medidas = await page.evaluate(() => ({
        ancho: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        // Solo los montos muy largos obligan a deslizar la tabla. Ningún número se corta.
        cuotas: [...document.querySelectorAll('.desliza:has(> .cuotas:not(.larga, .muy-larga))')].filter((caja) => caja.scrollWidth > caja.clientWidth + 1).length,
        celdas: [...document.querySelectorAll('.cuotas th, .cuotas td')].filter((celda) => celda.scrollWidth > celda.clientWidth + 1).map((celda) => celda.textContent),
        chicos: [...document.querySelectorAll('button, .boton, .laminas a, .turnos a, .fallas a, .errores a, .ventana-ejemplos a, select, input:not([type=checkbox]), .casilla, summary')]
          .filter((control) => control.offsetParent && control.getBoundingClientRect().height < 43.5).map((control) => control.textContent || control.name),
      }));
      expect(medidas, ruta).toEqual({ ancho: 0, cuotas: 0, celdas: [], chicos: [] });
    }
  });
}

test('la visita guiada se hace entera y termina en la bitácora', async ({ page }) => {
  const errores = [];
  page.on('console', (mensaje) => { if (mensaje.type() === 'error') errores.push(mensaje.text()); });
  page.on('pageerror', (error) => errores.push(error.message));
  const visita = page.locator('#visita');

  await page.goto('/');
  await expect(visita).toBeVisible();
  await expect(page.locator('.nube')).toHaveCount(0);
  await page.getByRole('button', { name: 'Empezar la visita' }).click();
  await expect(visita.getByRole('heading')).toHaveText('1. Abre la pieza roja');
  await expect(page.locator('.nube')).toHaveCount(1);
  await page.locator('#pieza-motor').click();

  await expect(visita.getByRole('heading')).toHaveText('2. Calcula uno que vence el 31');
  await visita.getByRole('button', { name: 'Muéstrame' }).click();
  await expect(page.locator('#ejemplo-fin-de-mes')).toBeFocused();
  await page.keyboard.press('Enter');

  await expect(visita.getByRole('heading')).toHaveText('3. Pon una hoja sobre la otra');
  await page.getByRole('button', { name: 'Poner la hoja nueva encima' }).click();

  await expect(visita.getByRole('heading')).toHaveText('4. Mete un error bien intencionado');
  // Cerrar y retomar en otra página, sin perder el paso.
  await visita.getByRole('button', { name: 'Cerrar' }).click();
  await page.goto('/bitacora');
  await page.getByRole('button', { name: 'Seguir la visita, paso 4' }).click();
  await visita.getByRole('button', { name: 'Llévame' }).click();
  await page.locator('#error-fin-de-mes').click();

  await expect(visita.getByRole('heading')).toHaveText('5. Dale el mando con ese error');
  await visita.getByRole('button', { name: 'Llévame' }).click();
  await page.locator('#turno-nuevo').click();

  await expect(visita.getByRole('heading')).toHaveText('6. Vuelve atrás');
  await page.locator('#volver').click();
  await expect(visita.getByRole('heading')).toHaveText('Visita terminada');
  await visita.getByRole('link', { name: 'Ver quién decidió cada cosa' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Quién propuso, quién decidió y qué lo prueba');
  await visita.getByRole('button', { name: 'Cerrar' }).click();
  await expect(page.getByRole('button', { name: 'Repetir la visita' })).toBeVisible();
  expect(errores).toEqual([]);
});

test('en el teléfono, la visita sigue junto al resultado', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/comparar');
  await page.getByRole('button', { name: 'Empezar la visita' }).click();
  await page.locator('#visita').getByRole('button', { name: 'Saltar' }).click();
  await page.locator('#ejemplo-fin-de-mes').click();
  await expect(page.locator('#visita').getByRole('heading')).toHaveText('3. Pon una hoja sobre la otra');
  await expect(page.locator('#visita').getByRole('heading')).toBeInViewport();
  await page.locator('[data-calco]').click();
  await expect(page.locator('#visita').getByRole('heading')).toHaveText('4. Mete un error bien intencionado');
  await expect(page.locator('.calco + #visita')).toBeVisible();
});

test('la visita se puede saltar entera y no aparece sola', async ({ page }) => {
  await page.goto('/comparar');
  await page.getByRole('button', { name: 'Empezar la visita' }).click();
  // Ya está en Comparar, pero el paso 1 no se da por hecho sin una acción.
  for (let paso = 0; paso < 6; paso += 1) await page.locator('#visita').getByRole('button', { name: 'Saltar' }).click();
  await expect(page.locator('#visita').getByRole('heading')).toHaveText('Visita terminada');
});

test('la hoja nueva queda justo encima de la antigua y vuelve', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/romper?error=fin-de-mes');
    const boton = page.locator('[data-calco]');
    const separacion = () => page.evaluate(() => {
      const [antigua, nueva] = [...document.querySelectorAll('.hoja')].map((hoja) => hoja.getBoundingClientRect());
      return Math.round(Math.abs(antigua.left - nueva.left) + Math.abs(antigua.top - nueva.top) + Math.abs(antigua.width - nueva.width) + Math.abs(antigua.height - nueva.height));
    });
    expect(await separacion()).toBeGreaterThan(100);
    await boton.click();
    await expect(boton).toHaveAttribute('aria-pressed', 'true');
    expect(await separacion()).toBeLessThanOrEqual(1);
    await expect(page.locator('[data-calco-texto]')).toHaveText('No calzan: donde hay diferencia, los números salen dobles.');
    await boton.click();
    expect(await separacion()).toBeGreaterThan(100);
  }
});

test('el formulario calcula un crédito propio y conserva lo escrito', async ({ page }) => {
  await page.goto('/comparar');
  await page.getByLabel('Monto').fill('850.000');
  await page.getByLabel(/^Cuotas, hasta/).fill('12');
  await page.getByLabel('Se paga').selectOption({ label: 'Cada 14 días' });
  await page.getByLabel('Usar dos decimales').check();
  await page.getByRole('button', { name: 'Calcular cuotas' }).click();
  await expect(page.getByRole('heading', { name: 'Las 12 cuotas calzan en todo' })).toBeInViewport();
  await expect(page.getByLabel('Monto')).toHaveValue('850.000');
  await expect(page.getByLabel('Usar dos decimales')).toBeChecked();

  await page.getByLabel('Monto').fill('mucho');
  await page.getByRole('button', { name: 'Calcular cuotas' }).click();
  await expect(page.getByLabel('Monto')).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('heading', { name: 'Falta corregir 1 dato' })).toBeVisible();
});

test.describe('sin JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('se compara igual y no quedan botones muertos', async ({ page }) => {
    await page.goto('/comparar?ejemplo=feriado');
    await expect(page.getByRole('heading', { name: 'Las 6 cuotas calzan en todo' })).toBeVisible();
    await expect(page.locator('[data-calco]')).toBeHidden();
    await expect(page.locator('#visita')).toBeHidden();
  });
});
