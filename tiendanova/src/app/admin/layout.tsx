import type { Metadata } from "next";
import Link from "next/link";
import { AdminNav } from "@/components/admin-nav";
import { editableOrders } from "@/lib/access";
import { db } from "@/lib/db";
import { ensureSamples } from "@/lib/samples";
import { currentUser, requirePanel } from "@/lib/session";

export const metadata: Metadata = {
  title: { default: "Panel de la tienda", template: "%s | Panel TiendaNova" },
  robots: { index: false },
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Cada página vuelve a llamar a requirePanel(): un layout no se ejecuta en
  // todas las navegaciones y no sirve como única puerta.
  const panel = await requirePanel();
  if (panel.demo) await ensureSamples(db);
  // Las cuentas temporales ya tienen la franja de demostración en el encabezado.
  const ownAccount = panel.demo && !(await currentUser())?.temporary;
  const [toShip, returns] = await Promise.all([
    db.order.count({ where: { status: "PAID", ...editableOrders(panel) } }),
    db.returnRequest.count({
      where: { status: "REQUESTED", order: editableOrders(panel) },
    }),
  ]);
  return (
    <div className="wrap page sheet admin">
      {ownAccount && (
        <p className="demo-bar">
          <strong>Panel de demostración.</strong> Lo que creas es privado y lo
          puedes modificar. Lo demás es de ejemplo y solo se mira.{" "}
          <Link href="/#catalogo">Ir a la tienda</Link>
        </p>
      )}
      <AdminNav toShip={toShip} returns={returns} />
      {children}
      {panel.demo && !ownAccount && (
        <p className="small muted">
          Modificas lo que creas tú; lo demás es de ejemplo y solo se mira.
        </p>
      )}
    </div>
  );
}
