import type { Metadata } from "next";
import Link from "next/link";
import { ProductForm } from "@/components/admin-forms";
import { requirePanel } from "@/lib/session";

export const metadata: Metadata = { title: "Crear producto" };

export default async function NewProductPage() {
  const panel = await requirePanel();
  return (
    <>
      <nav aria-label="Ruta" className="crumbs">
        <Link href="/admin/productos">Productos</Link>
      </nav>
      <h1>Crear producto</h1>
      {panel.demo && (
        <p className="muted">
          Aparecerá en la tienda solo cuando la visites con esta cuenta.
        </p>
      )}
      <div className="form-width">
        <ProductForm demo={panel.demo} />
      </div>
    </>
  );
}
