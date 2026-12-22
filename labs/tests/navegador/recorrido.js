// Recorrido real en el navegador por los tres laboratorios y la administración.
//
// Requiere el servidor en marcha en modo invitado y Playwright instalado en
// tests/interrogatorio (npm ci). Desde la raíz del repositorio:
//   node labs/tests/navegador/recorrido.js http://127.0.0.1:4108 <PANEL_CLAVE> [carpeta-de-capturas]
// La clave es la que se usó al levantar el servidor local, nunca la real.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium, expect: esperar } = require(path.resolve(__dirname, "../../../tests/interrogatorio/node_modules/@playwright/test"));
const expect = esperar.configure({ timeout: 15_000 });

const [base = "http://127.0.0.1:4108", clave, carpeta] = process.argv.slice(2);
const MEDIDAS = [[1440, "oscuro"], [390, "claro"], [320, "oscuro"]];

async function recorrer(navegador, ancho, tema) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: 850 }, reducedMotion: "reduce" });
  await contexto.addInitScript((t) => localStorage.setItem("tema", t), tema);
  const page = await contexto.newPage();
  const fallas = [];
  page.on("pageerror", (e) => fallas.push(e.message));
  // 503 es «ocupado» y se reintenta; cualquier otro error del servidor es una falla.
  page.on("console", (m) => m.type() === "error" && !/status of (4\d\d|503)/.test(m.text()) && fallas.push(m.text()));
  page.on("request", (r) => !r.url().startsWith(base) && !/^(data|blob):/.test(r.url()) && fallas.push(`petición externa: ${r.url()}`));
  const mensaje = page.locator("#mensaje");
  const revisar = async (nombre) => {
    const desborde = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(desborde <= 0, `${nombre} se desborda ${desborde} px a ${ancho} px`);
    const chicos = await page.locator("button:visible, select:visible, .barra a:visible").evaluateAll((l) => l.filter((n) => n.getBoundingClientRect().height < 43).map((n) => n.textContent));
    assert.deepEqual(chicos, [], `${nombre}: controles de menos de 44 px`);
    const sinNombre = await page.locator("input:visible, select:visible, textarea:visible").evaluateAll((l) => l.filter((n) => !n.labels?.length && !n.getAttribute("aria-label")).length);
    assert.equal(sinNombre, 0, `${nombre}: campos sin etiqueta`);
    if (carpeta) await page.screenshot({ path: `${carpeta}/${nombre}-${ancho}.png`, fullPage: true });
  };

  await page.goto(base);
  await expect(page.locator(".puerta")).toHaveCount(3);
  await revisar("inicio");

  // DataLab
  await page.locator(".puerta").first().click();
  await expect(page.locator("h1")).toHaveText("DataLab");
  await expect(page.locator(".vacio")).toContainText("Todavía no hay archivos");
  await page.locator("#ejemplo").click();
  await expect(page.locator(".hallazgos")).toContainText("3 filas repetidas");
  await expect(page.locator("#respuesta h3")).toHaveText("Suma de total por sucursal");
  await expect(page.locator("#respuesta li").first()).toBeVisible();
  await expect(page.locator("#respuesta")).not.toContainText("false");
  await page.locator("#q-operacion").selectOption("count");
  await expect(page.locator("#q-metrica")).toBeHidden();
  await page.locator("#q-filtro").selectOption("categoría");
  await page.locator("#q-valor").selectOption("Pinturas");
  await page.getByRole("button", { name: "Calcular" }).click();
  await expect(page.locator("#respuesta h3")).toContainText("solo categoría: Pinturas");
  const bajada = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar para Excel" }).click();
  assert.equal((await bajada).suggestedFilename(), "ventas-ferreteria-limpio.csv");
  await revisar("datalab");
  const subir = (name, contenido) => page.locator("#archivo").setInputFiles({ name, mimeType: "application/octet-stream", buffer: Buffer.from(contenido) });
  await subir("foto.exe", "x");
  await expect(mensaje).toContainText("no sirve aquí");
  await subir("vacio.csv", "");
  await expect(mensaje).toContainText("está vacío");
  await subir("malo.csv", "a,b\n1,2,3\n");
  await expect(mensaje).toContainText("La fila 2 tiene 3 columnas");
  await subir("<img src=x onerror=alert(1)>.csv", "a\n<b>x</b>\n");
  await expect(page.locator("#resultado h2").first()).toHaveText("<img src=x onerror=alert(1)>.csv");
  await expect(page.locator(".archivo")).toHaveCount(2);
  const borrar = page.locator(".archivo").first().locator(".peligro");
  await borrar.click();
  await expect(borrar).toHaveText("Sí, borrar");
  await borrar.click();
  await expect(page.locator(".archivo")).toHaveCount(1);

  // DocFlow
  await page.getByRole("link", { name: "DocFlow" }).click();
  await page.getByRole("button", { name: "Leer factura" }).click();
  await expect(mensaje).toContainText("sin problemas");
  await page.getByRole("button", { name: "Con el folio repetido" }).click();
  await page.getByRole("button", { name: "Leer factura" }).click();
  await expect(page.locator(".factura").first()).toContainText("Posible pago doble");
  await page.getByRole("button", { name: "Leer factura" }).click();
  await expect(mensaje).toContainText("Ya subiste este mismo documento");
  await page.getByRole("button", { name: "Con el IVA mal calculado" }).click();
  await page.getByRole("button", { name: "Leer factura" }).click();
  const conIva = page.locator(".factura").first();
  await expect(conIva).toContainText("19 % del neto es $15.200");
  await conIva.getByLabel("Motivo de tu decisión").fill("Corregido con el proveedor");
  await conIva.getByRole("button", { name: "Aprobar" }).click();
  await expect(mensaje).toContainText("No se puede aprobar");
  await conIva.getByLabel("IVA").fill("15.200");
  await conIva.getByLabel("Total").fill("95.200");
  await conIva.getByRole("button", { name: "Aprobar" }).click();
  await expect(conIva.locator(".sello")).toHaveText("Aprobada");
  await conIva.locator("summary").click();
  await expect(conIva).toContainText("Corregido con el proveedor");
  const copia = page.locator(".factura").nth(1);
  await copia.getByLabel("Motivo de tu decisión").fill("Es un duplicado");
  await copia.getByRole("button", { name: "Rechazar" }).click();
  await expect(copia.locator(".sello")).toHaveText("Rechazada");
  // La primera subida encuentra el lector ocupado: la página espera y repite.
  await page.route("**/api/documents/upload*", (r) => r.fulfill({ status: 503, headers: { "Retry-After": "1" }, json: { detail: "Ocupado" } }), { times: 1 });
  await page.locator("#archivo").setInputFiles(path.resolve(__dirname, "../../web/ejemplos/factura-ejemplo.pdf"));
  await expect(mensaje).toContainText("Espero mi turno");
  await expect(page.locator(".factura").first()).toContainText("Aceros Cordillera", { timeout: 40000 });
  await expect(page.locator(".factura")).toHaveCount(4);
  await expect(page.locator(".factura").first()).toContainText("RUT, fecha, IVA y total están en orden");
  await revisar("docflow");

  // CloudOps (sin comprobar servicios reales: eso los despertaría)
  await page.getByRole("link", { name: "CloudOps" }).click();
  await expect(page.locator(".servicio")).toHaveCount(8);
  const alerta = page.locator('[data-servicio="snake"]');
  await alerta.locator("summary").click();
  await alerta.getByLabel("Abrir un incidente si falla").check();
  await alerta.getByLabel("Fallos seguidos").fill("3");
  await alerta.getByRole("button", { name: "Guardar alerta" }).click();
  await expect(alerta.locator("summary")).toHaveText("Alerta activa: avisa tras 3 fallos seguidos");
  await page.getByLabel("Qué pasó").fill("La página tardó demasiado en abrir");
  await page.getByRole("button", { name: "Registrar incidente" }).click();
  await expect(page.locator(".incidente")).toContainText("Abierto");
  await page.getByRole("button", { name: "Marcar como resuelto" }).click();
  await expect(page.locator(".incidente")).toContainText("Resuelto");
  await revisar("cloudops");

  // API y administración
  await page.goto(`${base}/docs`);
  await expect(page.locator(".ruta").nth(20)).toBeVisible();
  await revisar("api");
  await page.goto(`${base}/admin`);
  if (clave) {
    await page.locator("#clave").fill(clave);
    await page.getByRole("button", { name: "Entrar" }).click();
    await expect(page.locator("tbody tr").first()).toBeVisible();
    await revisar("admin");
    await page.getByRole("button", { name: "Salir" }).click();
    await expect(page.locator("#clave")).toHaveValue("");
  }

  // Borrar todo deja un espacio nuevo y vacío
  await page.goto(`${base}/docflow`);
  await expect(page.locator(".factura")).toHaveCount(4);
  await page.getByRole("button", { name: "Borrar mis datos ahora" }).click();
  await page.getByRole("button", { name: "Sí, borrar todo" }).click();
  await expect(page.locator("#facturas .vacio")).toBeVisible();
  assert.deepEqual(fallas, []);
  await contexto.close();
  console.log(`✓ ${ancho} px, tema ${tema}`);
}

(async () => {
  const navegador = await chromium.launch();
  const resultados = await Promise.allSettled(MEDIDAS.map(([ancho, tema]) => recorrer(navegador, ancho, tema)));
  await navegador.close();
  for (const [i, r] of resultados.entries()) if (r.status === "rejected") console.error(`✗ ${MEDIDAS[i][0]} px: ${r.reason.message.slice(0, 700)}`);
  process.exitCode = resultados.some((r) => r.status === "rejected") ? 1 : 0;
})();
