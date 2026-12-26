import type { Metadata } from "next";
import Link from "next/link";
import { logout, removeAddress } from "@/app/actions";
import { AddressForm, DeleteAccount } from "@/components/customer-forms";
import { shortId } from "@/lib/commerce";
import { longDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { money } from "@/lib/money";
import { temporaryDays } from "@/lib/samples";
import { requireUser } from "@/lib/session";
import { statusNames } from "@/lib/validation";

export const metadata: Metadata = {
  title: "Mi cuenta",
  robots: { index: false },
};

export default async function AccountPage() {
  const user = await requireUser("cuenta");
  const [orders, addresses] = await Promise.all([
    db.order.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { items: { select: { name: true, quantity: true } } },
    }),
    db.address.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  return (
    <section className="wrap page sheet">
      <div className="heading">
        <div>
          <h1>Hola, {user.name}</h1>
          <p className="muted">
            {user.temporary
              ? `Cuenta temporal de demostración. Se borra ${temporaryDays} días después de crearla, y si cierras sesión no podrás volver a entrar.`
              : user.email}
          </p>
        </div>
        <form action={logout}>
          <button className="button">Cerrar sesión</button>
        </form>
      </div>
      <div className="split">
        <section aria-labelledby="orders-title">
          <h2 id="orders-title">Pedidos</h2>
          {orders.length ? (
            <ul className="rows">
              {orders.map((order, index) => (
                <li key={order.id}>
                  <Link
                    href={`/cuenta/pedidos/${order.id}`}
                    className="order"
                    data-guia={index ? undefined : "mis-pedidos"}
                  >
                    <span>
                      <strong>Pedido {shortId(order.id)}</strong>
                      <span className="small muted">
                        {order.items
                          .map((item) => `${item.quantity} × ${item.name}`)
                          .join(", ")}
                      </span>
                      <span className="small muted">
                        {longDate(order.createdAt)}
                      </span>
                    </span>
                    <span>
                      <strong>{money(order.total)}</strong>
                      <span className={`status ${order.status}`}>
                        {statusNames[order.status]}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty">
              <p>Todavía no haces pedidos de prueba.</p>
              <Link href="/#mesa" className="button main">
                Armar mi mesa
              </Link>
            </div>
          )}
        </section>
        <div className="stack loose">
          <section aria-labelledby="addresses-title">
            <h2 id="addresses-title">Direcciones</h2>
            {addresses.length > 0 && (
              <ul className="rows">
                {addresses.map((address) => (
                  <li key={address.id} className="address">
                    <div>
                      <strong>{address.label}</strong>
                      <p className="small muted">
                        {address.street}, {address.city}, {address.region}
                      </p>
                    </div>
                    <form action={removeAddress}>
                      <input type="hidden" name="id" value={address.id} />
                      <button
                        className="link"
                        aria-label={`Eliminar dirección ${address.label}`}
                      >
                        Eliminar
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            )}
            <details className="fold" open={!addresses.length}>
              <summary>Agregar dirección</summary>
              <AddressForm />
            </details>
          </section>
          {user.role !== "ADMIN" && (
            <section aria-labelledby="data-title">
              <h2 id="data-title">Tus datos</h2>
              <p className="muted">
                Puedes borrar todo lo que guardaste en esta demo cuando quieras.
              </p>
              <DeleteAccount temporary={user.temporary} />
            </section>
          )}
        </div>
      </div>
    </section>
  );
}
