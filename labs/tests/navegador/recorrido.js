// Recorrido real en el navegador por los tres laboratorios y la administración.
//
// Requiere el servidor en marcha en modo invitado y Playwright instalado en
// tests/interrogatorio (npm ci). Desde la raíz del repositorio:
//   node labs/tests/navegador/recorrido.js http://127.0.0.1:8001 <PANEL_CLAVE> [carpeta-de-capturas]
// La clave es la que se usó al levantar el servidor local, nunca la real.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium, expect: esperar } = require(path.resolve(__dirname, "../../../tests/interrogatorio/node_modules/@playwright/test"));
const expect = esperar.configure({ timeout: 15_000 });

const [base = "http://127.0.0.1:8001", clave, carpeta] = process.argv.slice(2);
const MEDIDAS = [[1440, "oscuro"], [390, "claro"], [320, "oscuro"]];

async function recorrer(navegador, ancho, tema) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: 850 }, reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"] });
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
    // En el escritorio las celdas de la planilla son densas, como en Excel; en el teléfono miden 44 px.
    const chicos = await page.locator(`button${ancho > 900 ? ":not(.celda)" : ""}:visible, select:visible, summary:visible, .barra a:visible`).evaluateAll((l) => l.filter((n) => n.getBoundingClientRect().height < 42.9).map((n) => n.textContent));
    assert.deepEqual(chicos, [], `${nombre}: controles de menos de 44 px`);
    const regreso = page.locator(".volver-portafolio");
    await expect(regreso).toBeVisible();
    assert.equal(await regreso.getAttribute("href"), "https://gervasio.sbs/#laboratorios");
    const sinNombre = await page.locator("input:visible, select:visible, textarea:visible").evaluateAll((l) => l.filter((n) => !n.labels?.length && !n.getAttribute("aria-label")).length);
    assert.equal(sinNombre, 0, `${nombre}: campos sin etiqueta`);
    if (carpeta) await page.screenshot({ path: `${carpeta}/${nombre}-${ancho}.png`, fullPage: true });
  };

  await page.goto(base);
  await expect(page.locator(".puerta")).toHaveCount(3);
  await revisar("inicio");

  // DataLab
  await page.getByRole("link", { name: "Ordenar la planilla" }).click();
  await expect(page.locator("h1")).toHaveText("Trae la planilla que te mandaron");
  await expect(page.locator("#guia")).toContainText("¿Primera vez?");
  await page.getByRole("button", { name: "Ahora no" }).click();
  await expect(page.locator("#guia")).toHaveCount(0);
  await page.locator("#ejemplo").click();
  await expect(page.locator("h1")).toHaveText("De 76 filas quedan 72");
  await expect(page.locator(".hallazgos")).toContainText("3 filas repetidas");
  await expect(page.locator("#respuesta h3")).toContainText("Maipú: 1.942.590, 39 % del total");
  await expect(page.locator(".pregunta-hecha")).toContainText("Suma de total por sucursal. Con 72 filas limpias");
  await expect(page.locator(".pregunta-hecha")).toContainText("2 no tenían un número");
  // La celda pintada se explica con palabras y la fila quitada queda enfrente.
  const llego = page.locator('[data-hoja="llego"]');
  const queda = page.locator('[data-hoja="queda"]');
  await expect(llego.locator("tbody tr")).toHaveCount(10);
  await llego.locator(".m-rut .celda").click();
  await expect(page.locator(".nombre-celda")).toHaveText("C7");
  await expect(page.locator(".dice")).toContainText("debería ser 0");
  await llego.locator(".m-fecha .celda").click();
  await expect(page.locator(".dice")).toContainText("usa día-mes-año");
  await llego.locator(".m-espacios .celda").click();
  await expect(page.locator(".dice")).toContainText("espacios de más");
  await llego.locator(".f-repetida .celda").first().click();
  await expect(page.locator(".dice")).toContainText("La fila 74 es igual a la fila 10");
  await page.locator('[data-tipo="repetida"]').click();
  await expect(llego.locator("tbody tr")).toHaveCount(3);
  if (ancho <= 900) {
    await expect(queda).toBeHidden();
    await page.getByRole("button", { name: "Como queda" }).click();
  }
  await expect(queda.locator("tbody tr").first()).toContainText("Quitada, repetía la fila 10");
  await page.locator('[data-tipo="todas"]').click();
  await expect(queda.locator("tbody tr")).toHaveCount(76);
  await page.locator('[data-tipo="cambios"]').click();
  await expect(page.locator("#respuesta li").first()).toBeVisible();
  await expect(page.locator("#respuesta")).not.toContainText("false");
  await page.getByText("Armar otra pregunta").click();
  await page.locator("#q-operacion").selectOption("count");
  await expect(page.locator("#q-metrica")).toBeHidden();
  await page.locator("#q-filtro").selectOption("categoría");
  await page.locator("#q-valor").selectOption("Pinturas");
  await page.getByRole("button", { name: "Calcular" }).click();
  await expect(page.locator(".pregunta-hecha")).toContainText("solo categoría: Pinturas");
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
  await expect(page.locator(".bajada")).toContainText("<img src=x onerror=alert(1)>.csv");
  await expect(queda.locator("tbody")).toContainText("<b>x</b>");
  await expect(page.locator(".archivo")).toHaveCount(2);
  const borrar = page.locator(".archivo").first().locator(".peligro");
  await borrar.click();
  await expect(borrar).toHaveText("Sí, borrar");
  await borrar.click();
  await expect(page.locator(".archivo")).toHaveCount(1);

  // DocFlow
  await page.getByRole("link", { name: "DocFlow" }).click();
  await expect(page.locator("h1")).toHaveText("Elige una factura");
  await page.locator('[data-sobre="buena"]').click();
  await expect(mensaje).toContainText("sin observaciones");
  await expect(page.locator(".notas")).toContainText("RUT, fecha, IVA y total están en orden");
  await page.locator('[data-sobre="repetida"]').click();
  await expect(page.locator(".observaciones")).toContainText("Posible pago doble");
  await expect(page.locator(".c-folio")).toHaveClass(/marcado/);
  await page.getByText("Pegar el texto").click();
  await page.getByLabel("Texto de la factura").fill(await page.locator(".leido pre").innerText());
  await page.getByRole("button", { name: "Leer factura" }).click();
  await expect(mensaje).toContainText("Ya subiste este mismo documento");
  await page.getByLabel("Motivo de tu decisión").fill("Es un duplicado");
  await page.getByRole("button", { name: "Rechazar" }).click();
  await expect(page.locator(".sello")).toHaveText("Rechazada");
  await page.locator('[data-sobre="iva"]').click();
  await expect(page.locator("h1")).toHaveText("¿Pagas esta factura?");
  await expect(page.locator(".observaciones")).toContainText("19 % del neto es $15.200");
  await expect(page.locator(".marcado")).toHaveCount(1);
  await page.locator(".observaciones button").click();
  await expect(page.getByLabel("IVA 19 %")).toBeFocused();
  await page.getByLabel("Motivo de tu decisión").fill("Corregido con el proveedor");
  await page.getByRole("button", { name: "Aprobar pago" }).click();
  await expect(mensaje).toContainText("No se puede aprobar");
  // Preguntar prepara el mensaje y no decide nada.
  await page.getByRole("button", { name: "Preguntar al proveedor" }).click();
  await expect(page.getByLabel("Mensaje para el proveedor")).toHaveValue(/folio 388 del 18-11-2026[^]*15\.200/);
  await page.getByRole("button", { name: "Copiar mensaje" }).click();
  await expect(mensaje).toContainText("Mensaje copiado");
  await expect(page.locator('[data-pila="review"] [aria-current]')).toContainText("Esperas respuesta");
  await page.getByLabel("IVA 19 %").fill("15.200");
  await page.getByLabel("Total").fill("95.200");
  await page.getByRole("button", { name: "Aprobar pago" }).click();
  await expect(page.locator(".sello")).toHaveText("Aprobada");
  await expect(page.locator(".registro")).toContainText("Corregido con el proveedor");
  await expect(page.locator('[data-pila="approved"]')).toContainText("Suman $95.200");
  // La primera subida encuentra el lector ocupado: la página espera y repite.
  await page.route("**/api/documents/upload*", (r) => r.fulfill({ status: 503, headers: { "Retry-After": "1" }, json: { detail: "Ocupado" } }), { times: 1 });
  await page.locator("#archivo").setInputFiles(path.resolve(__dirname, "../../web/ejemplos/factura-ejemplo.pdf"));
  await expect(mensaje).toContainText("Espero mi turno");
  await expect(page.getByLabel("Proveedor", { exact: true })).toHaveValue("Aceros Cordillera SpA", { timeout: 40000 });
  await expect(page.locator(".ficha-factura")).toHaveCount(4);
  await expect(page.locator(".notas")).toContainText("RUT, fecha, IVA y total están en orden");
  await revisar("docflow");

  // CloudOps (sin comprobar servicios reales: eso los despertaría)
  await page.getByRole("link", { name: "CloudOps" }).click();
  await expect(page.locator(".puesto")).toHaveCount(9);
  await expect(page.locator('[data-servicio="flota"] h3')).toHaveText("Rentacar");
  const alerta = page.locator('[data-servicio="snake"]');
  await alerta.locator("summary").click();
  await alerta.getByLabel("Anotar una novedad si falla").check();
  await alerta.getByLabel("Fallos seguidos").fill("3");
  await alerta.getByRole("button", { name: "Guardar aviso" }).click();
  await expect(alerta.locator("summary")).toHaveText("Aviso puesto: se anota tras 3 fallos seguidos");
  await page.getByLabel("Qué pasó").fill("La página tardó demasiado en abrir");
  await page.getByRole("button", { name: "Anotar", exact: true }).click();
  await expect(page.locator(".incidente")).toContainText("Abierta, lleva");
  await expect(page.locator("#entrega")).toContainText("Quedan abiertas: Portafolio, La página tardó demasiado en abrir.");
  await page.getByRole("button", { name: "Cerrar novedad" }).click();
  await expect(page.locator(".incidente")).toContainText("Cerrada a las");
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
  await expect(page.locator(".ficha-factura")).toHaveCount(4);
  await page.getByRole("button", { name: "Borrar mis datos ahora" }).click();
  await page.getByRole("button", { name: "Sí, borrar todo" }).click();
  await expect(page.locator(".en-blanco")).toBeVisible();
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
