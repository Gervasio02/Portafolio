const { expect, test } = require("@playwright/test");

// Óptimo por programación dinámica (Held-Karp), un método distinto al de la
// página: si los dos coinciden, el «óptimo exacto» que muestra es correcto.
function heldKarp(p) {
  const n = p.length - 1;
  const d = (a, b) => Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1]) / 20;
  const mejor = Array.from({ length: 1 << n }, () => Array(n).fill(Infinity));
  for (let i = 0; i < n; i++) mejor[1 << i][i] = d(0, i + 1);
  for (let m = 1; m < 1 << n; m++) for (let i = 0; i < n; i++) if (mejor[m][i] < Infinity) {
    for (let j = 0; j < n; j++) if (!(m & (1 << j))) {
      const s = m | (1 << j);
      mejor[s][j] = Math.min(mejor[s][j], mejor[m][i] + d(i + 1, j + 1));
    }
  }
  return Math.min(...mejor.at(-1).map((v, i) => v + d(i + 1, 0)));
}
const km = (texto) => Number(texto.replace(" km", "").replace(".", "").replace(",", "."));
const largo = (p, r) => r.slice(1).reduce((s, b, i) => s + Math.hypot(p[r[i]][0] - p[b][0], p[r[i]][1] - p[b][1]) / 20, 0);

async function abrir(page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/laboratorio-ia/");
  await page.getByRole("button", { name: "Voraces" }).click();
  await page.getByRole("button", { name: "Reparto" }).click();
}

test("el reparto calcula bien la ruta y el óptimo exacto", async ({ page }) => {
  await abrir(page);
  for (const n of [4, 6, 7, 8, 8, 8, 8]) {
    await page.locator("#t-cantidad").fill(String(n));
    await page.locator("#t-nuevas").click();
    await page.locator("#t-optimizar").click();
    const { paradas, ruta } = await page.evaluate(() => window.Reparto.leer());
    expect(paradas).toHaveLength(n + 1);
    expect(ruta[0]).toBe(0);
    expect(ruta.at(-1)).toBe(0);
    expect([...new Set(ruta)].sort((a, b) => a - b)).toEqual([...paradas.keys()]);
    const [voraz, mejorada, optimo] = await Promise.all(["#t-vecino", "#t-2opt", "#t-optimo"].map(async (s) => km(await page.locator(s).innerText())));
    expect(mejorada).toBeCloseTo(largo(paradas, ruta), 0);
    expect(optimo).toBeCloseTo(heldKarp(paradas), 0);
    expect(voraz).toBeGreaterThanOrEqual(mejorada);
    expect(mejorada).toBeGreaterThanOrEqual(optimo);
    await expect(page.locator("#t-estado")).toContainText(/óptimo exacto/);
    await expect(page.locator("#t-estado")).not.toContainText(/\b1 mejoras|^0 mejoras|a 0 %/);
  }
});

test("tocar el mapa suma paradas y el contador las sigue hasta el máximo", async ({ page }) => {
  await abrir(page);
  await page.locator("#tsp").click({ position: { x: 20, y: 20 } });
  await expect(page.locator("#t-cantidad-valor")).toHaveText("9");
  await expect(page.locator("#t-cantidad")).toHaveValue("9");
  await expect(page.locator("#t-optimo")).toHaveText("Solo hasta 8 paradas");
  await page.locator("#t-cantidad").fill("40");
  await page.locator("#tsp").click({ position: { x: 20, y: 20 } });
  await expect(page.locator("#t-estado")).toContainText("máximo de 40 paradas");
  await expect(page.locator("#t-cantidad-valor")).toHaveText("40");
  await page.locator("#t-optimizar").click();
  const { ruta } = await page.evaluate(() => window.Reparto.leer());
  expect(new Set(ruta).size).toBe(41);
});

test("cada experimento explica para qué le sirve a una empresa", async ({ page }) => {
  await page.goto("/laboratorio-ia/");
  const vistos = new Set();
  for (const familia of await page.locator("#familias button").all()) {
    await familia.click();
    for (const escena of [null, ...(await page.locator("#escenas button").all())]) {
      if (escena) await escena.click();
      await expect(page.locator("#empresa")).toContainText(/^En una empresa: .{30,}/);
      vistos.add(await page.locator("#empresa").innerText());
    }
  }
  expect(vistos.size).toBe(7);
});
