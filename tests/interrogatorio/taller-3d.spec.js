const { expect, test } = require("@playwright/test");

// Sin tarjeta gráfica (CI) el 3D se dibuja con el procesador y va más lento.
test.describe.configure({ timeout: 90_000 });

const abrir = async (page, movimiento = "reduce") => {
  const errores = [];
  page.on("pageerror", (e) => errores.push(e.message));
  await page.emulateMedia({ reducedMotion: movimiento });
  await page.goto("/3d/");
  await expect(page.locator("#d-piezas")).not.toHaveText("–", { timeout: 20_000 });
  await expect(page.locator("#aviso")).toBeHidden();
  return errores;
};
// Con movimiento reducido el visor queda quieto: dos capturas iguales = nada cambió.
const foto = async (page) => {
  await page.waitForTimeout(700);
  return (await page.locator("#lienzo").screenshot()).toString("base64");
};

test("el Taller 3D se maneja con teclado y con botones", async ({ page }) => {
  const errores = await abrir(page);
  const inicio = await foto(page);
  await page.locator("#lienzo").focus();
  await page.keyboard.press("ArrowRight");
  const girado = await foto(page);
  expect(girado).not.toBe(inicio);
  await page.getByRole("button", { name: "Acercar" }).click();
  expect(await foto(page)).not.toBe(girado);
  await page.getByRole("button", { name: "Centrar" }).click();
  await page.waitForTimeout(600);
  await page.locator("#lienzo").blur();
  for (const modelo of ["Furgón de la flota", "Rack de bodega", "Emblema GE"]) {
    await page.getByRole("button", { name: modelo }).click();
    for (const vista of ["Malla", "Aristas", "Capas", "Material"]) await page.getByRole("button", { name: vista, exact: true }).click();
  }
  await expect(page.locator("#d-triangulos")).toHaveText(/^\d/);
  expect(errores).toEqual([]);
});

test("la altura impresa se controla a mano", async ({ page }) => {
  await abrir(page);
  await expect(page.locator("#control-capas")).toBeHidden();
  await page.getByRole("button", { name: "Capas", exact: true }).click();
  await expect(page.locator("#capas-valor")).toHaveText("100 %");
  const completo = await foto(page);
  await page.locator("#capas").fill("40");
  await expect(page.locator("#capas-valor")).toHaveText("40 %");
  expect(await foto(page)).not.toBe(completo);
  await expect(page.locator("#capas-valor")).toHaveText("40 %");
});

test("la rueda baja la página y solo acerca con el visor enfocado", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 500 });
  await abrir(page);
  await page.locator("#lienzo").scrollIntoViewIfNeeded();
  await page.locator("#lienzo").hover();
  const antes = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, 120);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(antes);
  await page.waitForTimeout(400);
  await page.locator("#lienzo").click();
  const fijo = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => scrollY)).toBe(fijo);
});

test("si el visor no carga, lo dice", async ({ page }) => {
  await page.route("**/vendor/three.min.js", (r) => r.abort());
  await page.goto("/3d/");
  await expect(page.locator("#aviso")).toContainText("No pude cargar el visor 3D");
});

test("Taller 3D y Reparto no desbordan en teléfonos", async ({ page }) => {
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await abrir(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.goto("/laboratorio-ia/");
    await page.getByRole("button", { name: "Voraces" }).click();
    await page.getByRole("button", { name: "Reparto" }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});
