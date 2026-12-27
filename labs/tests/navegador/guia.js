// La guía de cada herramienta, de principio a fin y haciendo la tarea real.
//
// Requiere lo mismo que recorrido.js. «Hacer la ronda» consulta las direcciones
// que tenga configuradas el servidor: para no despertar las apps publicadas, la
// prueba responde esa petición (POST /api/cloudops/check) sin llegar a ellas.
//   node labs/tests/navegador/guia.js http://127.0.0.1:8001 [carpeta-de-capturas]
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium, expect: esperar } = require(path.resolve(__dirname, "../../../tests/interrogatorio/node_modules/@playwright/test"));
const expect = esperar.configure({ timeout: 15_000 });
const [base = "http://127.0.0.1:8001", carpeta] = process.argv.slice(2);

async function seguir(navegador, ancho) {
  const contexto = await navegador.newContext({ viewport: { width: ancho, height: 850 }, reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"] });
  const page = await contexto.newPage();
  const fallas = [];
  page.on("pageerror", (e) => fallas.push(e.message));
  await page.route("**/api/cloudops/check", (r) => r.fulfill({ json: {} }));
  const guia = page.locator("#guia");
  const paso = async (n, total, nombre) => {
    await expect(guia.locator(".cuenta")).toHaveText(`Paso ${n} de ${total}`);
    await expect(page.locator(".solo-lector[aria-live]")).toContainText(`Paso ${n} de ${total}`);
    const senal = page.locator(".senalado");
    await expect(senal).toHaveCount(1);
    // La guía está a la vista, no tapa lo que explica y nada se desborda.
    await expect(guia).toBeInViewport();
    const choque = await page.evaluate(() => {
      const [a, b] = [document.querySelector("#guia"), document.querySelector(".senalado")].map((x) => x.getBoundingClientRect());
      return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
    });
    assert.equal(choque, false, `${nombre}, paso ${n}: la guía tapa el control a ${ancho} px`);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${nombre}, paso ${n}: se desborda a ${ancho} px`);
    if (carpeta) await page.screenshot({ path: `${carpeta}/${nombre}-guia-${n}-${ancho}.png` });
  };
  const empezar = () => page.getByRole("button", { name: "Empezar la guía" }).click();
  const terminar = async () => {
    await expect(guia.locator("h2")).toHaveText("Terminaste");
    await guia.getByRole("button", { name: "Cerrar" }).click();
    await expect(guia).toHaveCount(0);
  };

  // DataLab
  await page.goto(`${base}/datalab`);
  await empezar();
  await paso(1, 5, "datalab");
  await expect(guia.locator("h2")).toBeFocused();
  await guia.getByRole("button", { name: "Muéstrame dónde" }).click();
  await expect(page.locator("#ejemplo")).toBeFocused();
  await page.keyboard.press("Enter");
  await paso(2, 5, "datalab");
  // Se retoma donde quedó, con la misma planilla abierta.
  await page.reload();
  await paso2Guardado();
  await page.locator(".hojas .celda:visible").first().click();
  await paso(3, 5, "datalab");
  await page.locator('[data-tipo="repetida"]').click();
  await paso(4, 5, "datalab");
  await page.getByRole("button", { name: "¿Qué sucursal suma más total?" }).click();
  await paso(5, 5, "datalab");
  await page.getByRole("button", { name: "Descargar para Excel" }).click();
  await terminar();
  await page.getByRole("button", { name: "Guía", exact: true }).click();
  await expect(guia.locator(".cuenta")).toHaveText("Paso 1 de 5");
  await guia.getByRole("button", { name: "Saltar este paso" }).click();
  await expect(guia.locator(".cuenta")).toHaveText("Paso 2 de 5");
  await guia.getByRole("button", { name: "Cerrar la guía" }).click();
  await expect(page.getByRole("button", { name: "Guía", exact: true })).toBeFocused();
  await expect(page.locator(".senalado")).toHaveCount(0);

  async function paso2Guardado() {
    await expect(guia.locator(".cuenta")).toHaveText("Paso 2 de 5");
  }

  // DocFlow
  await page.goto(`${base}/docflow`);
  await empezar();
  await paso(1, 6, "docflow");
  await page.locator('[data-sobre="iva"]').click();
  await paso(2, 6, "docflow");
  await page.locator(".observaciones button").first().click();
  await paso(3, 6, "docflow");
  await page.locator("#preguntar").click();
  await paso(4, 6, "docflow");
  await page.getByLabel("IVA 19 %").fill("15.200");
  await expect(guia.locator(".cuenta")).toHaveText("Paso 4 de 6");
  await page.getByLabel("Total").fill("95.200");
  await paso(5, 6, "docflow");
  await page.getByLabel("Motivo de tu decisión").fill("El proveedor corrigió el IVA");
  await page.getByRole("button", { name: "Aprobar pago" }).click();
  await paso(6, 6, "docflow");
  const bajada = page.waitForEvent("download");
  await page.getByRole("button", { name: "Descargar para contabilidad" }).click();
  assert.equal((await bajada).suggestedFilename(), "facturas-aprobadas.csv");
  await terminar();

  // CloudOps
  await page.goto(`${base}/cloudops`);
  await empezar();
  await paso(1, 5, "cloudops");
  await page.getByRole("button", { name: "Hacer la ronda" }).click();
  await paso(2, 5, "cloudops");
  const puesto = page.locator('[data-servicio="snake"]');
  await puesto.locator("summary").click();
  await puesto.getByLabel("Anotar una novedad si falla").check();
  await puesto.getByRole("button", { name: "Guardar aviso" }).click();
  await paso(3, 5, "cloudops");
  await page.getByLabel("Qué pasó").fill("Tardó en abrir la partida");
  await page.getByRole("button", { name: "Anotar", exact: true }).click();
  await paso(4, 5, "cloudops");
  await page.getByRole("button", { name: "Cerrar novedad" }).click();
  await paso(5, 5, "cloudops");
  await page.getByRole("button", { name: "Copiar entrega" }).click();
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /No quedan novedades abiertas/);
  await terminar();

  // Con el espacio borrado, una guía a medias vuelve a empezar.
  await page.evaluate(() => {
    sessionStorage.clear();
    localStorage.setItem("labs-guia-docflow", JSON.stringify({ estado: "abierta", paso: 3 }));
  });
  await page.goto(`${base}/docflow`);
  await expect(guia.locator(".cuenta")).toHaveText("Paso 1 de 6");
  assert.deepEqual(fallas, []);
  await contexto.close();
  console.log(`✓ guías a ${ancho} px`);
}

(async () => {
  const navegador = await chromium.launch();
  for (const ancho of [1440, 390, 320]) {
    await seguir(navegador, ancho).catch((e) => {
      console.error(`✗ guías a ${ancho} px: ${e.message.slice(0, 700)}`);
      process.exitCode = 1;
    });
  }
  await navegador.close();
})();
