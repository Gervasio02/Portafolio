import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";

async function register(page: Page, name = "Cliente de prueba") {
  await page.getByLabel("Nombre", { exact: true }).fill(name);
  await page
    .getByLabel("Correo electrónico")
    .fill(`cliente-${randomUUID()}@example.test`);
  await page.getByLabel("Contraseña").fill("test-password-123!");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
}
async function saveAddress(page: Page) {
  await page.getByLabel("Nombre de la dirección").fill("Casa demo");
  await page.getByLabel("Calle y número").fill("Calle de prueba 123");
  await page.getByLabel("Comuna").fill("Rengo");
  await page.getByLabel("Región").selectOption("O’Higgins");
  await page.getByRole("button", { name: "Guardar dirección" }).click();
}
async function openDemo(page: Page) {
  await page.goto("/panel-demo");
  await page.getByRole("button", { name: "Abrir el panel" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Resumen" })).toBeVisible();
}
/** Id del producto de práctica de quien está en el panel. */
async function ownProduct(page: Page) {
  await page.goto("/admin/productos");
  await page.getByRole("link", { name: /Lámpara de práctica/ }).click();
  await expect(page).toHaveURL(/\/admin\/productos\/\w+$/);
  return page.url().split("/").at(-1)!;
}

test("el carrito de visitante sobrevive y termina en una compra simulada", async ({
  page,
  browser,
}) => {
  await page.goto("/");
  const quickFilters = page.getByRole("navigation", {
    name: "Accesos por categoría",
  });
  await quickFilters.getByRole("link", { name: "Iluminación" }).click();
  await expect(
    quickFilters.getByRole("link", { name: "Iluminación" }),
  ).toHaveAttribute("aria-current", "page");
  // Sin tildes también encuentra «Lámpara», y conserva la categoría.
  await page
    .getByRole("searchbox", { name: "Buscar productos" })
    .fill("lampara escritorio");
  await page.getByRole("button", { name: "Filtrar" }).click();
  await expect(page).toHaveURL(/category=LIGHTING/);
  await page
    .locator(".product-grid")
    .getByRole("link", { name: /Lámpara de escritorio Aura/ })
    .click();
  await page.getByRole("button", { name: "Ver imagen 2" }).click();
  await expect(
    page.getByRole("button", { name: "Ver imagen 2" }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Agregar al carrito" }).click();
  await page.getByRole("link", { name: "Ver carrito" }).click();
  await expect(page).toHaveURL(/\/carrito$/);
  await page.reload();
  await expect(
    page.getByRole("link", { name: "Lámpara de escritorio Aura" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Inicia sesión para comprar" }).click();
  await page.getByRole("link", { name: "Regístrate" }).click();

  // Los errores se explican junto al campo y no borran lo escrito.
  await page.getByLabel("Nombre", { exact: true }).fill("Ana");
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(page.getByText("Hay 2 campos por corregir.")).toBeVisible();
  await expect(page.getByLabel("Nombre", { exact: true })).toHaveValue("Ana");
  await expect(page.getByLabel("Correo electrónico")).toBeFocused();

  await register(page);
  await expect(page).toHaveURL(/\/carrito$/);
  await expect(page.getByText("Sumamos lo que habías elegido")).toBeVisible();
  await saveAddress(page);
  await page.getByLabel("Cupón").fill("NADA");
  await page.getByRole("button", { name: "Pagar (simulado)" }).click();
  await expect(page.getByText("El cupón «NADA» no existe")).toBeVisible();
  await page.getByLabel("Cupón").fill("demo10");
  await page.getByLabel("Rechazar el pago").check();
  await page.getByRole("button", { name: "Pagar (simulado)" }).click();
  await expect(page.getByText("El pago simulado fue rechazado")).toBeVisible();
  await expect(page.getByLabel("Cupón")).toHaveValue("demo10");
  await page.getByLabel("Aprobar el pago").check();
  await page.getByRole("button", { name: "Pagar (simulado)" }).click();
  await expect(page.getByText("Compra de prueba confirmada")).toBeVisible();
  await expect(page.getByText("Descuento con DEMO10")).toBeVisible();
  const activeStep = page.locator('[aria-current="step"]');
  await expect(activeStep).toContainText("Pago simulado aprobado");
  const orderUrl = page.url().split("?")[0];
  const code = (await page.locator("h1").innerText()).replace("Pedido ", "");

  const other = await browser.newContext();
  const stranger = await other.newPage();
  await stranger.goto(new URL("/registro", orderUrl).href);
  await register(stranger, "Otra persona");
  await expect(stranger).toHaveURL(/\/$/);
  await stranger.goto(orderUrl);
  await expect(
    stranger.getByRole("heading", { name: "Página no disponible" }),
  ).toBeVisible();
  // Sin panel, las páginas y la exportación de la tienda no entregan nada.
  for (const path of ["/admin", "/admin/clientes", "/admin/pedidos/exportar"]) {
    await stranger.goto(new URL(path, orderUrl).href);
    await expect(stranger).toHaveURL(/\/panel-demo$/);
  }
  await other.close();

  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (email && password) {
    const context = await browser.newContext();
    const admin = await context.newPage();
    await admin.goto(new URL("/entrar?volver=panel", orderUrl).href);
    await admin.getByLabel("Correo electrónico").fill(email);
    await admin.getByLabel("Contraseña").fill(password);
    await admin.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(admin).toHaveURL(/\/admin$/);
    await admin.goto(new URL(`/admin/pedidos?q=${code}`, orderUrl).href);
    await admin.getByRole("link", { name: code }).click();
    await admin.getByLabel("Transporte").fill("Despacho Demo");
    await admin.getByLabel("Código de seguimiento").fill("TN-001");
    await admin.getByRole("button", { name: "Marcar como enviado" }).click();
    await expect(
      admin.getByRole("button", { name: "Marcar como entregado" }),
    ).toBeVisible();
    await page.reload();
    await expect(activeStep).toContainText("Pedido enviado");
    await expect(page.getByText("TN-001")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Cancelar pedido" }),
    ).toHaveCount(0);
    await admin.getByRole("button", { name: "Marcar como entregado" }).click();
    await expect(admin.locator('[aria-current="step"]')).toContainText(
      "Pedido entregado",
    );
    await context.close();
    await page.reload();
    await expect(activeStep).toContainText("Pedido entregado");
    await page.getByText("Solicitar una devolución").click();
    await page.getByLabel("Motivo").fill("No combina con mi escritorio.");
    await page.getByRole("button", { name: "Enviar solicitud" }).click();
    await expect(activeStep).toContainText("Devolución solicitada");
  }
});

test("el cliente cancela un pedido solo después de confirmar", async ({
  page,
}) => {
  await page.goto("/registro");
  await register(page);
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/catalogo/cuaderno-mapa");
  await page.getByRole("button", { name: "Agregar al carrito" }).click();
  await expect(page.getByText("Agregado al carrito.")).toBeVisible();
  await page.goto("/carrito");
  await saveAddress(page);
  await page.getByRole("button", { name: "Pagar (simulado)" }).click();
  await expect(page.getByText("Compra de prueba confirmada")).toBeVisible();
  await page.getByRole("button", { name: "Cancelar pedido" }).click();
  await page.getByRole("button", { name: "Volver" }).click();
  await page.getByRole("button", { name: "Cancelar pedido" }).click();
  await page.getByRole("button", { name: "Sí, cancelar pedido" }).click();
  await expect(page.locator('[aria-current="step"]')).toContainText(
    "Pedido cancelado",
  );
  await page.goto("/cuenta");
  await page.getByRole("button", { name: "Eliminar mi cuenta" }).click();
  await page.getByLabel("Tu contraseña").fill("otra-contraseña");
  await page.getByRole("button", { name: "Sí, eliminar todo" }).click();
  await expect(page.getByText("La contraseña no coincide")).toBeVisible();
  await page.getByLabel("Tu contraseña").fill("test-password-123!");
  await page.getByRole("button", { name: "Sí, eliminar todo" }).click();
  await expect(page.getByRole("link", { name: "Entrar" })).toBeVisible();
});

test("un visitante prueba el panel sin afectar a la tienda ni a otros", async ({
  page,
  browser,
}) => {
  await openDemo(page);
  const own = await ownProduct(page);

  // Despacha su pedido de práctica.
  await page.goto("/admin/pedidos?estado=PAID");
  await page
    .getByRole("row")
    .filter({ hasText: "Visitante" })
    .getByRole("link")
    .click();
  await page.getByRole("button", { name: "Marcar como enviado" }).click();
  await page.getByRole("button", { name: "Marcar como entregado" }).click();
  await expect(page.locator('[aria-current="step"]')).toContainText(
    "Pedido entregado",
  );

  // Pide su devolución como cliente y la responde como tienda.
  await page.goto("/cuenta");
  await page.getByRole("link", { name: /Lámpara de práctica/ }).click();
  await page.getByText("Solicitar una devolución").click();
  await page.getByLabel("Motivo").fill("Llegó en otro color.");
  await page.getByRole("button", { name: "Enviar solicitud" }).click();
  await expect(page.locator('[aria-current="step"]')).toContainText(
    "Devolución solicitada",
  );
  await page.goto("/admin/devoluciones");
  await page.getByLabel("Rechazar").check();
  await page.getByRole("button", { name: "Responder solicitud" }).click();
  await expect(
    page.getByText("Explica al cliente por qué rechazas la devolución."),
  ).toBeVisible();
  await page.getByLabel("Aprobar y reponer el stock").check();
  await page.getByRole("button", { name: "Responder solicitud" }).click();
  await expect(page.getByText("Aprobada", { exact: true })).toBeVisible();

  // Crea un producto con variante: él lo ve en la tienda.
  await page.goto("/admin/productos/nuevo");
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect(page.getByText("Escribe el nombre del producto.")).toBeVisible();
  await expect(page.getByText("Selecciona al menos una foto.")).toBeVisible();
  const name = `Repisa ${randomUUID().slice(0, 6)}`;
  await page.getByLabel("Nombre", { exact: true }).fill(name);
  await page.getByLabel("Descripción").fill("Repisa ficticia para la prueba.");
  await page.getByLabel("Precio en pesos").fill("12990");
  await page.getByLabel("Stock inicial").fill("4");
  await page.getByRole("checkbox", { name: "Cuadernos" }).check();
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect(page.getByText("Producto creado.")).toBeVisible();
  await page.getByLabel("Unidades").fill("-9");
  await page.getByLabel("Motivo").selectOption("ADJUSTMENT");
  await page.getByRole("button", { name: "Actualizar stock" }).click();
  await expect(page.getByText("No puedes descontar más")).toBeVisible();
  await page.getByLabel("Unidades").fill("-1");
  await page.getByRole("button", { name: "Actualizar stock" }).click();
  await expect(page.getByText("Descontaste 1 unidad.")).toBeVisible();
  await page.getByText("Agregar variante", { exact: true }).first().click();
  await page.getByLabel("Nombre de la variante").fill("Negra");
  await page.getByLabel("SKU").fill(`REP-${randomUUID().slice(0, 8)}`);
  await page.getByLabel("Diferencia de precio").fill("1000");
  await page.getByLabel("Stock inicial").fill("2");
  await page.getByRole("button", { name: "Agregar variante" }).click();
  await expect(page.getByText("Agregaste la variante Negra.")).toBeVisible();
  await page.getByRole("link", { name: "Ver en la tienda" }).click();
  await page.getByRole("radio", { name: /Negra/ }).check();
  await expect(page.locator(".detail-price")).toHaveText("$13.990");
  const privateUrl = page.url();

  // Otra persona no ve ni el producto ni su ficha en el panel.
  const context = await browser.newContext();
  const visitor = await context.newPage();
  await openDemo(visitor);
  for (const url of [
    privateUrl,
    new URL(`/admin/productos/${own}`, privateUrl).href,
  ]) {
    await visitor.goto(url);
    await expect(
      visitor.getByRole("heading", { name: "Página no disponible" }),
    ).toBeVisible();
  }

  // Y si cambia el id oculto del formulario, el servidor lo rechaza.
  await ownProduct(visitor);
  const forms = visitor.locator('form:has(input[name="slug"])');
  await forms.locator('input[name="id"]').evaluate((input, id) => {
    (input as HTMLInputElement).value = id;
  }, own);
  await visitor.getByLabel("Precio en pesos").fill("1");
  await visitor.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(
    visitor.getByText("solo puedes modificar lo que creaste tú"),
  ).toBeVisible();
  await context.close();
  await page.goto(`/admin/productos/${own}`);
  await expect(page.getByLabel("Precio en pesos")).toHaveValue("19990");

  // Lo de la tienda se mira, pero no trae formularios.
  await page.goto("/admin/productos?q=teclado");
  await page.getByRole("link", { name: /Teclado mecánico Forma/ }).click();
  await expect(page.getByText("en la demostración solo se mira")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Guardar cambios" }),
  ).toHaveCount(0);

  const download = page.waitForEvent("download");
  await page.goto("/admin/pedidos");
  await page.getByRole("link", { name: "Descargar CSV" }).click();
  expect((await download).suggestedFilename()).toMatch(/^pedidos-.*\.csv$/);
});

test("las páginas principales caben en teléfonos y no registran errores", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await openDemo(page);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const path of [
      "/",
      "/catalogo/teclado-forma",
      "/carrito",
      "/cuenta",
      "/admin",
      "/admin/pedidos",
      "/admin/productos",
      "/admin/productos/nuevo",
      "/admin/clientes",
      "/admin/devoluciones",
    ]) {
      await page.goto(path);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
        `${path} a ${width} px`,
      ).toBe(width);
    }
  }
  expect(errors).toEqual([]);
});

test("salud y cabeceras de seguridad", async ({ request }) => {
  const health = await request.get("/health");
  expect(health.status()).toBe(200);
  expect(health.headers()["access-control-allow-origin"]).toBe("*");
  for (const path of [
    "/",
    "/api/products/x/availability",
    "/api/auth/session",
  ]) {
    const response = await request.get(path);
    expect(
      response.headers()["access-control-allow-origin"],
      path,
    ).toBeUndefined();
    expect(response.headers()["x-content-type-options"]).toBe("nosniff");
  }
  const home = await request.get("/");
  expect(home.headers()["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
});

test("capturas de documentación", async ({ page }) => {
  test.skip(!process.env.CAPTURE_TN_SCREENSHOTS);
  await page.setViewportSize({ width: 1420, height: 1160 });
  const shot = async (name: string) => {
    await page.waitForLoadState("networkidle");
    await page.screenshot({
      path: `docs/screenshots/${name}.jpg`,
      type: "jpeg",
      quality: 83,
      animations: "disabled",
    });
  };
  await page.goto("/");
  await shot("catalogo");
  await openDemo(page);
  await shot("panel");
});

test("la administradora publica, ajusta y archiva un producto", async ({
  page,
}) => {
  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  test.skip(!email || !password);
  await page.goto("/entrar?volver=panel");
  await page.getByLabel("Correo electrónico").fill(email!);
  await page.getByLabel("Contraseña").fill(password!);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Resumen" })).toBeVisible();
  await page.goto("/admin/productos/nuevo");
  const suffix = randomUUID().slice(0, 8);
  await page
    .getByLabel("Nombre", { exact: true })
    .fill(`Producto de prueba ${suffix}`);
  await page
    .getByLabel("Descripción")
    .fill("Producto ficticio para probar la administración.");
  await page.getByLabel("Precio en pesos").fill("12990");
  await page.getByLabel("Stock inicial").fill("4");
  await page.getByRole("checkbox", { name: "Lámpara gris" }).check();
  await page.getByRole("button", { name: "Crear producto" }).click();
  await expect(page.getByText("Producto creado.")).toBeVisible();
  const slug = `producto-de-prueba-${suffix}`;
  await page.getByLabel("Unidades").fill("5");
  await page.getByRole("button", { name: "Actualizar stock" }).click();
  await expect(page.getByText("Sumaste 5 unidades.")).toBeVisible();
  const adminUrl = page.url().split("?")[0];
  await page.goto(`/catalogo/${slug}`);
  await expect(page.getByText("9 unidades disponibles")).toBeVisible();
  await page.goto(adminUrl);
  await page.getByRole("button", { name: "Archivar producto" }).click();
  await expect(
    page.getByRole("button", { name: "Volver a publicar" }),
  ).toBeVisible();
  await page.goto(`/catalogo/${slug}`);
  await expect(
    page.getByRole("heading", { name: "Página no disponible" }),
  ).toBeVisible();
});

test("varias contraseñas equivocadas bloquean los intentos", async ({
  page,
}) => {
  await page.goto("/entrar");
  await page
    .getByLabel("Correo electrónico")
    .fill(`nadie-${randomUUID()}@example.test`);
  await page.getByLabel("Contraseña").fill("no-es-la-clave");
  const enter = page.getByRole("button", { name: "Entrar", exact: true });
  for (let attempt = 0; attempt < 8; attempt++) {
    const answer = page.waitForResponse(
      (response) => response.request().method() === "POST",
    );
    await enter.click();
    await answer;
    await expect(enter).toBeEnabled();
  }
  await expect(page.getByText("no coinciden")).toBeVisible();
  await enter.click();
  await expect(page.getByText("Demasiados intentos fallidos")).toBeVisible();
});
