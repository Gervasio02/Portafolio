import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "@fontsource-variable/archivo/wdth.css";
import { currentUser } from "@/lib/session";
import { db } from "@/lib/db";
import { CartLink } from "@/components/cart-link";
import { logout } from "./actions";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "TiendaNova: lámparas, teclados y accesorios de escritorio",
    template: "%s | TiendaNova",
  },
  description:
    "Tienda de demostración con compra simulada y panel para el dueño. Lámparas, teclados, audífonos y cuadernos para tu escritorio.",
  openGraph: {
    title: "TiendaNova",
    description:
      "Tienda de demostración con compra simulada y panel para el dueño.",
    locale: "es_CL",
    type: "website",
  },
};
export const viewport: Viewport = { themeColor: "#0e4f42" };

function Brand() {
  return (
    <Link href="/" className="brand">
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden>
        <path d="M4 21V3l16 18V3" fill="none" strokeWidth="5" />
      </svg>
      TiendaNova
    </Link>
  );
}

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await currentUser();
  const cart = user
    ? await db.cartItem.aggregate({
        where: { userId: user.id },
        _sum: { quantity: true },
      })
    : null;
  return (
    <html lang="es-CL" data-scroll-behavior="smooth">
      <body>
        <a className="skip" href="#main">
          Ir al contenido
        </a>
        <header className="topbar">
          <div className="wrap">
            <Brand />
            <nav aria-label="Principal">
              <Link href="/#catalogo">Catálogo</Link>
              {user?.role === "ADMIN" && <Link href="/admin">Administrar</Link>}
              {user?.role === "DEMO" && <Link href="/admin">Mi panel</Link>}
              <Link href={user ? "/cuenta" : "/entrar"}>
                {user ? "Mi cuenta" : "Entrar"}
              </Link>
              <CartLink saved={cart?._sum.quantity ?? 0} />
            </nav>
          </div>
        </header>
        <main id="main" tabIndex={-1}>
          {children}
        </main>
        <footer className="footer">
          <div className="wrap">
            <div>
              <Brand />
              <p>
                Tienda ficticia de demostración. Los pagos son simulados y nada
                se despacha.
              </p>
            </div>
            <nav aria-label="Pie de página">
              <Link href="/#catalogo">Catálogo</Link>
              <Link href="/panel-demo">Panel de la tienda</Link>
              {user && (
                <form action={logout}>
                  <button className="link">Cerrar sesión</button>
                </form>
              )}
            </nav>
          </div>
        </footer>
        <nav aria-label="Portafolio">
          <a
            className="volver-portafolio"
            href="https://gervasio.sbs/#tiendanova"
            title="Volver al portafolio de Gervasio Torres"
          >
            <span aria-hidden="true">←</span> Portafolio
          </a>
        </nav>
      </body>
    </html>
  );
}
