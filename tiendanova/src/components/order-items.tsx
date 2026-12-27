import { money } from "@/lib/money";
import { addressSchema } from "@/lib/validation";
import { Thumb } from "./thumb";

/** Detalle de compra, igual para el cliente y para la tienda. */
export function OrderItems({
  order,
}: {
  order: {
    total: number;
    discount: number;
    coupon: string | null;
    address: unknown;
    items: {
      id: string;
      name: string;
      variantName: string | null;
      price: number;
      quantity: number;
      product: { slug: string; images: string[] };
    }[];
  };
}) {
  const address = addressSchema.safeParse(order.address);
  return (
    <section className="stub" aria-labelledby="items-title">
      <h2 id="items-title">Qué lleva</h2>
      <ul className="sheet-lines">
        {order.items.map((item) => (
          <li key={item.id}>
            <Thumb slug={item.product.slug} image={item.product.images[0]} />
            <span>
              {item.quantity} × {item.name}
              {item.variantName && `, ${item.variantName}`}
            </span>
            <span>{money(item.price * item.quantity)}</span>
          </li>
        ))}
        {order.discount > 0 && (
          <li>
            <span>Descuento con {order.coupon}</span>
            <span>−{money(order.discount)}</span>
          </li>
        )}
      </ul>
      <p className="total">
        <span>Total simulado</span>
        <strong>{money(order.total)}</strong>
      </p>
      {address.success && (
        <p className="small muted">
          Entrega en {address.data.street}, {address.data.city},{" "}
          {address.data.region}
        </p>
      )}
    </section>
  );
}
