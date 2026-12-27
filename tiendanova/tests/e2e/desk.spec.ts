import { test, expect, type Page } from "@playwright/test";

const enterAs = async (page: Page, role: "cliente" | "dueño") => {
  await page.goto("/entrar");
  await page.getByRole("button", { name: `Entrar como ${role}` }).click();
  await expect(page.getByText(`Demo como ${role}`)).toBeVisible();
};
const total = (page: Page) => page.locator(".cut-list .total strong");
const guide = (page: Page) => page.getByRole("region", { name: "Guía" });

test("un visitante arma su mesa con el teclado y la pasa al carrito", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  await expect(total(page)).toHaveText("$101.970");
  await expect(page.getByText("Falta luz")).toBeVisible();
  await page.getByRole("radio", { name: "100 cm" }).check();
  await expect(page.locator(".desk")).toHaveAccessibleName(
    /Mesa de 100 por 60 cm con 3 piezas/,
  );
  await page
    .getByRole("button", { name: /Lámpara de lectura Bruma, 14 × 34 cm/ })
    .or(page.locator(".drawer button", { hasText: "Bruma" }))
    .first()
    .click();
  await expect(page.getByText("Falta luz")).toHaveCount(0);
  await expect(total(page)).toHaveText("$131.960");

  // Con flechas el mouse se mueve hasta toparse con el teclado.
  const mouse = page.locator(".desk").getByRole("button", { name: /Mouse/ });
  await mouse.focus();
  await page.keyboard.press("Shift+ArrowLeft");
  await expect(page.locator(".bench-work [role=status]")).toContainText(
    "Choca con Teclado mecánico Forma",
  );
  await expect(page.locator(".checks .bad")).toBeVisible();
  await page.keyboard.press("Shift+ArrowRight");
  await expect(page.getByText("Todo cabe sin toparse.")).toBeVisible();
  await page.keyboard.press("Delete");
  await expect(page.locator(".bench-work [role=status]")).toHaveText(
    "Quitaste Mouse inalámbrico Trazo.",
  );
  await expect(total(page)).toHaveText("$106.970");

  // Lo armado sobrevive a una recarga y pasa completo, una sola vez.
  await page.reload();
  await expect(total(page)).toHaveText("$106.970");
  await page.getByRole("button", { name: "Pasar al carrito" }).click();
  await page.getByRole("link", { name: "Ver hoja de pedido" }).click();
  await expect(page.locator(".cart-list > li")).toHaveCount(3);
  await expect(page.locator(".stub .total")).toContainText("$106.970");
  await page.goto("/");
  await page.getByRole("button", { name: "Pasar al carrito" }).click();
  await page.getByRole("link", { name: "Ver hoja de pedido" }).click();
  await expect(page.locator(".stub .total")).toContainText("$106.970");
});

test("una pieza se arrastra con el puntero y no sale de la mesa", async ({
  page,
}) => {
  await page.goto("/");
  const piece = page.locator(".desk").getByRole("button", { name: /Cuaderno/ });
  await piece.scrollIntoViewIfNeeded();
  const [from, desk] = [
    (await piece.boundingBox())!,
    (await page.locator(".desk").boundingBox())!,
  ];
  await page.mouse.move(from.x + 20, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(desk.x - 80, desk.y - 80, { steps: 6 });
  await page.mouse.up();
  await expect(piece).toHaveAccessibleName(
    /a 0 cm del lado izquierdo y a 39 cm del borde/,
  );
});

test("la guía del cliente avanza con lo que hace, se cierra y se retoma", async ({
  page,
}) => {
  await enterAs(page, "cliente");
  await page.getByRole("button", { name: "Empezar la guía" }).click();
  await expect(guide(page)).toContainText("Pon una lámpara en la mesa");
  await expect(page.locator("[data-senalado]")).toHaveCount(1);
  await page.getByRole("button", { name: "Mostrar dónde" }).click();
  await expect(page.locator("[data-senalado]")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(guide(page)).toContainText("Pasa la mesa al carrito");

  await guide(page).getByRole("button", { name: "Cerrar" }).click();
  await expect(guide(page)).toHaveCount(0);
  await expect(page.locator("[data-senalado]")).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: "Guía (paso 2)" }).click();
  await page.getByRole("button", { name: "Pasar al carrito" }).click();
  await expect(guide(page)).toContainText("Escribe el cupón DEMO10");
  await guide(page).getByRole("link", { name: "Ir a tu hoja" }).click();
  await page.getByLabel("Cupón").fill("demo10");
  await expect(guide(page)).toContainText("Paga en simulado");
  await page.getByRole("button", { name: "Pagar (simulado)" }).click();
  await expect(guide(page)).toContainText("Encuentra tu pedido");
  await guide(page).getByRole("link", { name: "Ir a Mi cuenta" }).click();
  await page.locator("[data-senalado]").click();
  await expect(guide(page)).toContainText("Tu pedido ya está en la tienda");
  await expect(
    guide(page).getByRole("button", { name: "Repetir la guía" }),
  ).toBeVisible();
});

test("la guía del dueño despacha, entrega, responde y repone", async ({
  page,
}) => {
  await enterAs(page, "dueño");
  await expect(page.locator(".slips > li")).toHaveCount(1);
  await expect(page.locator(".claims > li")).toHaveCount(1);
  await expect(page.locator(".shelf li").first()).toContainText(
    "Lámpara de práctica",
  );
  await page.getByRole("button", { name: "Empezar la guía" }).click();
  await page.locator("[data-senalado]").click();
  await page.getByRole("button", { name: "Marcar como enviado" }).click();
  await expect(guide(page)).toContainText("Confirma que llegó");
  await page.getByRole("button", { name: "Marcar como entregado" }).click();
  await expect(guide(page)).toContainText("Responde la devolución");
  await guide(page).getByRole("link", { name: "Ir a Devoluciones" }).click();
  await page.getByRole("button", { name: "Responder solicitud" }).click();
  await expect(guide(page)).toContainText("Repón la lámpara");
  await guide(page)
    .getByRole("link", { name: /Ir a lo que se está/ })
    .click();
  await page.locator("[data-senalado]").click();
  await page.getByLabel("Unidades").fill("6");
  await page.getByRole("button", { name: "Actualizar stock" }).click();
  await expect(guide(page)).toContainText("Mira lo vendido");
  await guide(page).getByRole("link", { name: "Ir a las ventas" }).click();
  await guide(page).getByRole("button", { name: "Ya lo hice" }).click();
  await expect(guide(page)).toContainText("Trastienda al día");
  await page.goto("/admin");
  await expect(page.getByText("Nada por despachar.")).toBeVisible();
  await expect(page.getByText("Nadie espera respuesta.")).toBeVisible();
});
