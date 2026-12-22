import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DemoForm } from "@/components/customer-forms";
import { currentUser } from "@/lib/session";
import { temporaryDays } from "@/lib/samples";

export const metadata: Metadata = {
  title: "Panel del dueño",
  description:
    "Prueba el panel de administración de una tienda: pedidos, stock, productos, clientes y ventas.",
};

export default async function PanelDemoPage() {
  const user = await currentUser();
  if (user?.role === "ADMIN" || user?.role === "DEMO") redirect("/admin");
  return (
    <section className="wrap page narrow">
      <h1>Administra la tienda por un rato</h1>
      <p className="lead">
        Entra al panel que usaría el dueño: pedidos por despachar, inventario,
        productos, clientes, devoluciones y ventas.
      </p>
      <dl className="facts">
        <div>
          <dt>Puedes modificar</dt>
          <dd>
            Los productos que crees y los pedidos que hagas tú. Te dejamos un
            producto y un pedido de práctica para empezar.
          </dd>
        </div>
        <div>
          <dt>Solo puedes mirar</dt>
          <dd>
            El catálogo de la tienda y un historial de clientes ficticios. Nunca
            verás datos de otros visitantes, ni ellos los tuyos.
          </dd>
        </div>
        <div>
          <dt>Tu cuenta</dt>
          <dd>
            {user
              ? "Seguirás en tu cuenta actual; solo se le agrega el panel."
              : `Creamos una temporal, sin pedirte datos. Se borra después de ${temporaryDays} días.`}
          </dd>
        </div>
      </dl>
      <DemoForm label="Abrir el panel de demostración" />
      {!user && (
        <p className="muted">
          ¿Administras esta tienda?{" "}
          <Link href="/entrar?volver=panel">Entra con tu cuenta</Link>
        </p>
      )}
    </section>
  );
}
