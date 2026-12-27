import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DemoForm } from "@/components/customer-forms";
import { currentUser } from "@/lib/session";
import { temporaryDays } from "@/lib/samples";

export const metadata: Metadata = {
  title: "Trastienda del dueño",
  description:
    "Prueba el panel de administración de una tienda: pedidos, stock, productos, clientes y ventas.",
};

export default async function PanelDemoPage() {
  const user = await currentUser();
  if (user?.role === "ADMIN" || user?.role === "DEMO") redirect("/admin");
  return (
    <section className="wrap page narrow sheet">
      <h1>Pasa detrás del mesón</h1>
      <p className="lead">
        Ahí está la trastienda del dueño: lo que hay que despachar hoy, lo que
        se acaba, las devoluciones por responder y lo vendido.
      </p>
      <dl className="facts">
        <div>
          <dt>Puedes modificar</dt>
          <dd>
            Los productos que crees y los pedidos que hagas tú. Te dejamos una
            lámpara, un pedido por despachar y una devolución de práctica.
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
      <DemoForm label="Abrir el panel de la tienda" />
      {!user && (
        <p className="muted">
          ¿Administras esta tienda?{" "}
          <Link href="/entrar?volver=panel">Entra con tu cuenta</Link>
        </p>
      )}
    </section>
  );
}
