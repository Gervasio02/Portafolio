import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { currentUser } from "@/lib/session";
import { db } from "@/lib/db";
import { Cart } from "@/components/cart";
import { AddressForm, CheckoutForm } from "@/components/customer-forms";
import { defaultDrawing } from "@/lib/pieces";

export const metadata: Metadata = {
  title: "Hoja de pedido",
  robots: { index: false },
};

export default async function CartPage() {
  const user = await currentUser();
  const [cart, addresses] = user
    ? await Promise.all([
        db.cartItem.findMany({
          where: { userId: user.id },
          include: { product: true },
          orderBy: [{ productId: "asc" }, { variantId: "asc" }],
        }),
        db.address.findMany({
          where: { userId: user.id },
          orderBy: { createdAt: "desc" },
          select: { id: true, label: true, street: true },
        }),
      ])
    : [[], []];
  const variantIds = cart
    .map((line) => line.variantId)
    .filter((id) => id !== "base");
  const variants = user
    ? await db.productVariant.findMany({ where: { id: { in: variantIds } } })
    : [];
  const items = cart.map(({ product, variantId, quantity }) => {
    const variant = variants.find((candidate) => candidate.id === variantId);
    return {
      productId: product.id,
      variantId,
      variantName: variant?.name,
      slug: product.slug,
      name: product.name,
      image: product.images[0] ?? defaultDrawing,
      price: product.price + (variant?.priceAdjustment ?? 0),
      stock: variantId === "base" ? product.stock : (variant?.stock ?? 0),
      quantity,
      active:
        product.active &&
        (!product.ownerId || product.ownerId === user?.id) &&
        (variantId === "base" || !!variant?.active),
    };
  });
  return (
    <section className="wrap page">
      <div className="heading">
        <h1>Hoja de pedido</h1>
        <p>Compra de prueba: revisa cantidades y medidas antes de pagar.</p>
      </div>
      <Cart signedIn={!!user} items={items}>
        {addresses.length ? (
          <CheckoutForm
            checkoutKey={randomUUID()}
            addresses={addresses}
            subtotal={items.reduce(
              (sum, line) => sum + line.price * line.quantity,
              0,
            )}
            disabled={items.some(
              (line) => !line.active || line.quantity > line.stock,
            )}
          />
        ) : (
          <>
            <h3>¿Dónde lo enviamos?</h3>
            <AddressForm />
          </>
        )}
      </Cart>
    </section>
  );
}
