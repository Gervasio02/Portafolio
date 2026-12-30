const { test, expect } = require('@playwright/test');

// Páginas públicas que forman una sola experiencia de portafolio.
const paginas = [
  '/',
  '/proyectos/',
  '/laboratorio.html',
  '/taskflow/',
  '/reservaya/',
  '/tiendanova/',
  '/interrogatorio/',
  '/cv.html',
  '/asistente/',
  '/bodeganet/',
  '/arquitectura/',
  '/estado/',
  '/a-pedido/',
  '/casos/flota/',
  '/casos/modernizador/',
  '/casos/sellito/',
  '/casos/cuadra/',
  '/casos/sereno/',
  '/casos/empleo/',
  '/casos/automatizacion/',
  '/casos/caja/',
  '/3d/',
  '/laboratorio-ia/',
  '/metricas/',
  '/novedades/',
  '/en/',
];

const canonicas = new Map([
  ['/', 'https://gervasio.sbs/'],
  ['/proyectos/', 'https://gervasio.sbs/proyectos/'],
  ['/laboratorio.html', 'https://gervasio.sbs/laboratorio.html'],
  ['/taskflow/', 'https://gervasio.sbs/taskflow/'],
  ['/reservaya/', 'https://gervasio.sbs/reservaya/'],
  ['/tiendanova/', 'https://gervasio.sbs/tiendanova/'],
  ['/interrogatorio/', 'https://gervasio.sbs/interrogatorio/'],
  ['/cv.html', 'https://gervasio.sbs/cv.html'],
  ['/asistente/', 'https://gervasio.sbs/asistente/'],
  ['/bodeganet/', 'https://gervasio.sbs/bodeganet/'],
  ['/arquitectura/', 'https://gervasio.sbs/arquitectura/'],
  ['/estado/', 'https://gervasio.sbs/estado/'],
  ['/a-pedido/', 'https://gervasio.sbs/a-pedido/'],
  ['/casos/flota/', 'https://gervasio.sbs/casos/flota/'],
  ['/casos/modernizador/', 'https://gervasio.sbs/casos/modernizador/'],
  ['/casos/sellito/', 'https://gervasio.sbs/casos/sellito/'],
  ['/casos/cuadra/', 'https://gervasio.sbs/casos/cuadra/'],
  ['/casos/sereno/', 'https://gervasio.sbs/casos/sereno/'],
  ['/casos/empleo/', 'https://gervasio.sbs/casos/empleo/'],
  ['/casos/automatizacion/', 'https://gervasio.sbs/casos/automatizacion/'],
  ['/casos/caja/', 'https://gervasio.sbs/casos/caja/'],
  ['/3d/', 'https://gervasio.sbs/3d/'],
  ['/laboratorio-ia/', 'https://gervasio.sbs/laboratorio-ia/'],
  ['/metricas/', 'https://gervasio.sbs/metricas/'],
  ['/novedades/', 'https://gervasio.sbs/novedades/'],
  ['/en/', 'https://gervasio.sbs/en/'],
]);

const hashDinamicos = new Set([
  '/laboratorio.html#taskflow',
  '/laboratorio.html#reservaya',
  '/laboratorio.html#tiendanova',
]);

test('ningún enlace interno ni recurso del portal está roto', async ({ page, request }) => {
  test.slow(); // Recorre todas las páginas del portal.
  const revisados = new Set();
  for (const ruta of paginas) {
    const fallidos = [];
    const registrar = (respuesta) => {
      const url = new URL(respuesta.url());
      if (url.origin === new URL(page.url()).origin && respuesta.status() >= 400) {
        fallidos.push(`${respuesta.status()} ${respuesta.url()}`);
      }
    };
    page.on('response', registrar);
    await page.goto(ruta, { waitUntil: 'domcontentloaded' });
    expect(fallidos, `recursos con error en ${ruta}`).toEqual([]);
    page.off('response', registrar);

    const enlaces = await page.$$eval('a[href]', (as) => as.map((a) => a.href));
    for (const url of enlaces) {
      const destino = new URL(url);
      if (destino.origin !== new URL(page.url()).origin) continue;
      destino.hash = '';
      if (revisados.has(destino.href)) continue;
      revisados.add(destino.href);
      const respuesta = await request.get(`${destino.pathname}${destino.search}`);
      expect(respuesta.status(), `enlace roto en ${ruta}: ${destino.href}`).toBeLessThan(400);
    }
  }
});

test('todos los enlaces internos con fragmento llegan a una sección válida', async ({ page }) => {
  test.slow(); // Recorre todas las páginas del portal.
  const enlaces = [];
  const vistos = new Set();
  for (const ruta of paginas) {
    await page.goto(ruta, { waitUntil: 'domcontentloaded' });
    const base = page.url();
    const hrefs = await page.$$eval('a[href*="#"]', (as) => as.map((a) => a.getAttribute('href')));
    for (const href of hrefs) {
      const destino = new URL(href, base);
      if (!destino.hash || destino.origin !== new URL(base).origin) continue;
      const completo = `${destino.pathname}${destino.search}${destino.hash}`;
      if (vistos.has(completo)) continue;
      vistos.add(completo);
      enlaces.push({ origen: ruta, destino: completo });
    }
  }

  for (const { origen, destino } of enlaces) {
    if (hashDinamicos.has(destino)) continue; // Estos tres fragmentos seleccionan una demo por JavaScript.
    await page.goto(destino, { waitUntil: 'domcontentloaded' });
    const id = decodeURIComponent(new URL(page.url()).hash.slice(1));
    const cantidad = await page.evaluate((fragmento) => document.querySelectorAll(`[id="${CSS.escape(fragmento)}"]`).length, id);
    expect(cantidad, `fragmento roto desde ${origen}: ${destino}`).toBe(1);
  }
});

for (const [ruta, canonical] of canonicas) {
  test(`metadatos completos en ${ruta}`, async ({ page }) => {
    await page.goto(ruta, { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveTitle(/Gervasio|Portafolio|TaskFlow|ReservaYa|TiendaNova|Interrogatorio/);
    const descripcion = await page.locator('meta[name="description"]').getAttribute('content');
    expect(descripcion?.trim().length, `descripción insuficiente en ${ruta}`).toBeGreaterThanOrEqual(20);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', canonical);
    await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', canonical);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', /\S+/);
    const descripcionSocial = await page.locator('meta[property="og:description"]').getAttribute('content');
    expect(descripcionSocial?.trim().length, `descripción social insuficiente en ${ruta}`).toBeGreaterThanOrEqual(20);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      /^https:\/\/gervasio\.sbs\/capturas\/[a-z-]+-social\.jpg$/,
    );
    await expect(page.locator('meta[property="og:image:width"]')).toHaveAttribute('content', '1200');
    await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute('content', '630');
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
  });
}

test('la portada publica datos estructurados verificables', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const contenido = await page.locator('script[type="application/ld+json"]').textContent();
  const datos = JSON.parse(contenido);
  const tipos = datos['@graph'].map((entrada) => entrada['@type']);
  expect(tipos).toEqual(expect.arrayContaining(['WebSite', 'Person', 'ProfilePage']));
  expect(datos['@graph'].find((entrada) => entrada['@type'] === 'Person').url).toBe('https://gervasio.sbs/');
});

test('404 no se indexa', async ({ page }) => {
  await page.goto('/404.html');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/i);
});

test('robots, sitemap y dominio personalizado están alineados', async ({ page, request }) => {
  const robots = await request.get('/robots.txt');
  expect(robots.status()).toBe(200);
  const robotsText = await robots.text();
  expect(robotsText).toMatch(/User-agent:\s*\*/i);
  expect(robotsText).toMatch(/Allow:\s*\//i);
  expect(robotsText).toContain('Sitemap: https://gervasio.sbs/sitemap.xml');

  const sitemap = await request.get('/sitemap.xml');
  expect(sitemap.status()).toBe(200);
  const xml = await sitemap.text();
  const errorXml = await page.evaluate((contenido) => {
    const documento = new DOMParser().parseFromString(contenido, 'application/xml');
    return documento.querySelector('parsererror')?.textContent || '';
  }, xml);
  expect(errorXml, 'sitemap.xml debe ser XML válido').toBe('');

  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  expect(new Set(urls)).toEqual(new Set(canonicas.values()));
  for (const url of urls) {
    expect(url).toMatch(/^https:\/\/gervasio\.sbs\//);
    const respuesta = await request.get(new URL(url).pathname);
    expect(respuesta.status(), `URL del sitemap no disponible: ${url}`).toBeLessThan(400);
  }

  const cname = await request.get('/CNAME');
  expect(cname.status()).toBe(200);
  expect((await cname.text()).trim()).toBe('gervasio.sbs');
});

for (const width of [320, 390, 768, 1440]) {
  test(`todas las páginas se adaptan sin desborde en ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const ruta of paginas) {
      await page.goto(ruta, { waitUntil: 'domcontentloaded' });
      const ancho = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(ancho, `desborde horizontal en ${ruta}`).toBeLessThanOrEqual(width);
    }
  });
}

for (const width of [320, 390]) {
  test(`navegación y acciones principales son táctiles en ${width}px`, async ({ page }) => {
    test.slow(); // Recorre todas las páginas del portal.
    await page.setViewportSize({ width, height: 900 });
    for (const ruta of paginas) {
      await page.goto(ruta, { waitUntil: 'domcontentloaded' });
      const controles = page.locator(
        'header nav a, .topbar a, a.boton, a.hero-link, .project-links a, .lab-nav a, button',
      );
      for (let index = 0; index < await controles.count(); index += 1) {
        const control = controles.nth(index);
        if (!(await control.isVisible())) continue;
        const caja = await control.boundingBox();
        expect(caja, `control sin caja visible en ${ruta}`).not.toBeNull();
        expect(caja.height, `control demasiado bajo en ${ruta}: ${await control.innerText()}`).toBeGreaterThanOrEqual(43.5);
        expect(caja.width, `control demasiado estrecho en ${ruta}: ${await control.innerText()}`).toBeGreaterThanOrEqual(43.5);
      }
    }
  });
}

test('el modo de movimiento reducido permanece utilizable', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Hola, soy Gervasio');
  await expect(page.locator('#niveles')).toBeVisible();
});

test('la pantalla de carga solo abre apps del registro', async ({ page }) => {
  await page.route('**/*.azurecontainerapps.io/**', (ruta) => ruta.abort());
  await page.goto('/cargando/?app=https://ejemplo.com');
  await expect(page.locator('#nombre')).toHaveText('No sé qué app abrir');
  await expect(page.locator('#abrir')).toHaveAttribute('href', '../index.html#niveles');
  await page.goto('/cargando/?app=taskflow');
  await expect(page.locator('#nombre')).toHaveText('TaskFlow');
  await expect(page.locator('#abrir')).toHaveAttribute('href', /taskflow-gervasio-std/);
});

test('la pantalla de carga lleva a la app cuando responde', async ({ page }) => {
  let intentos = 0;
  await page.route('**/api/health', (ruta) => (++intentos < 2 ? ruta.abort() : ruta.fulfill({ status: 200, body: 'ok' })));
  await page.route('https://taskflow-gervasio-std.*/', (ruta) => ruta.fulfill({ status: 200, contentType: 'text/html', body: '<h1>TaskFlow</h1>' }));
  await page.goto('/cargando/?app=taskflow');
  await page.waitForURL(/taskflow-gervasio-std/, { timeout: 15_000 });
});

test('abrir una app dormida pasa por la pantalla de carga', async ({ page, context }) => {
  await page.route('**/*.azurecontainerapps.io/**', (ruta) => ruta.abort());
  await page.goto('/');
  const [nueva] = await Promise.all([
    context.waitForEvent('page'),
    page.locator('#taskflow .links a').first().click(),
  ]);
  await expect(nueva).toHaveURL(/\/cargando\/\?app=taskflow$/);
});

test('los enlaces cortos llevan a la pantalla de carga', async ({ page }) => {
  await page.route('**/*.azurecontainerapps.io/**', (ruta) => ruta.abort());
  await page.goto('/tf/');
  await expect(page).toHaveURL(/\/cargando\/\?app=taskflow$/);
  await page.goto('/fl/');
  await expect(page).toHaveURL(/\/cargando\/\?app=flota$/);
});

test('el cuestionario de App a pedido valida y resume', async ({ page }) => {
  await page.goto('/a-pedido/');
  await page.getByRole('button', { name: 'Generar resumen' }).click();
  await expect(page.locator('#cuestionario-error')).toContainText('Falta indicar');
  await page.selectOption('select[name=problema]', 'stock');
  await page.fill('input[name=productos]', '1200');
  await page.fill('input[name=usuarios]', '4');
  await page.selectOption('select[name=origen]', 'planillas');
  await page.fill('input[name=fecha]', 'antes de marzo');
  await page.getByRole('button', { name: 'Generar resumen' }).click();
  await expect(page.locator('#resumen-proyecto')).toContainText('Que el stock cuadre siempre');
});

test('el tema claro se aplica y se recuerda', async ({ page }) => {
  await page.goto('/');
  await page.locator('.boton-tema').click();
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro');
  await page.goto('/estado/');
  await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro');
});

test('minimax no pierde y la poda ahorra nodos', async ({ page }) => {
  await page.goto('/laboratorio-ia/');
  await page.getByRole('button', { name: 'Probabilísticos' }).click();
  await page.locator('#rival').selectOption('Minimax');
  await page.locator('#gato button').nth(4).click();
  await expect(page.locator('#g-con')).not.toHaveText('–');
  const sin = Number((await page.locator('#g-sin').textContent()).replace(/\D/g, ''));
  const con = Number((await page.locator('#g-con').textContent()).replace(/\D/g, ''));
  expect(con).toBeLessThan(sin);
});

test('el formulario de contacto valida y confirma el envío', async ({ page }) => {
  await page.route('**/api/contacto', (ruta) => ruta.fulfill({ status: 201, contentType: 'application/json', body: '{"ok":true}', headers: { 'Access-Control-Allow-Origin': '*' } }));
  await page.route('**/*.azurecontainerapps.io/**/health', (ruta) => ruta.abort());
  await page.goto('/');
  const form = page.locator('#contacto-form');
  await form.getByRole('button', { name: 'Enviar mensaje' }).click();
  await expect(page.locator('#contacto-estado')).toContainText('Escribe tu nombre');
  await form.locator('input[name=nombre]').fill('Ana Pérez');
  await form.locator('input[name=correo]').fill('ana@ejemplo.cl');
  await form.locator('select[name=tipo]').selectOption('proyecto');
  await form.locator('textarea[name=mensaje]').fill('Necesito una app para el inventario de mi local.');
  await form.getByRole('button', { name: 'Enviar mensaje' }).click();
  await expect(page.locator('#contacto-estado')).toContainText('Recibí tu mensaje');
});

test('las novedades se listan y filtran', async ({ page }) => {
  await page.goto('/novedades/');
  await expect(page.locator('#lista li').first()).toContainText('pull request');
  await page.locator('#filtros button', { hasText: 'Portada' }).click();
  await expect(page.locator('#lista li').first()).toBeVisible();
});

test('la versión en inglés enlaza las dos lenguas', async ({ page }) => {
  await page.route('**/*.azurecontainerapps.io/**', (ruta) => ruta.abort());
  await page.goto('/');
  await expect(page.locator('link[hreflang="en"]')).toHaveAttribute('href', 'https://gervasio.sbs/en/');
  await page.getByRole('link', { name: 'English' }).click();
  await expect(page).toHaveURL(/\/en\/$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.en-proyecto')).toHaveCount(16);
  await page.getByRole('link', { name: 'Español' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es-CL');
});

test('toda página con visitas o asistente puede hablar con Laboratorios', () => {
  const { readdirSync, readFileSync } = require('node:fs');
  const { join } = require('node:path');
  const raiz = join(__dirname, '..', '..', 'portal');
  const bloqueadas = readdirSync(raiz, { recursive: true })
    .filter((archivo) => archivo.endsWith('.html'))
    .filter((archivo) => {
      const html = readFileSync(join(raiz, archivo), 'utf8');
      const politica = html.match(/default-src[^"]*/)?.[0];
      return (
        /(analitica|asistente)\.js/.test(html) &&
        politica &&
        !/connect-src[^;]*https:\/\/\*\.azurecontainerapps\.io/.test(politica)
      );
    });
  expect(bloqueadas).toEqual([]);
});
