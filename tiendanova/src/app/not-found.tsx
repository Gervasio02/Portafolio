import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Página no disponible" };

export default function NotFound() {
  return (
    <section className="wrap page narrow sheet">
      <h1>Página no disponible</h1>
      <p className="muted">
        Puede que el producto se haya retirado, que el enlace esté mal escrito o
        que el pedido sea de otra cuenta.
      </p>
      <Link href="/#catalogo" className="button main">
        Ver catálogo
      </Link>
    </section>
  );
}
