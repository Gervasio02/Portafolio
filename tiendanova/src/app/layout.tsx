import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "@fontsource-variable/archivo/wdth.css";
import { currentUser } from "@/lib/session";
import { db } from "@/lib/db";
import { CartLink } from "@/components/cart-link";
import { DemoBar } from "@/components/guide";
import { logout } from "./actions";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "TiendaNova: lámparas, teclados y accesorios de escritorio",
    template: "%s | TiendaNova",
  },
  description:
    "Comprueba si cabe antes de comprar: arma tu escritorio a escala con lámparas, teclados y accesorios. Tienda de demostración con compra simulada.",
  openGraph: {
    title: "TiendaNova",
    description:
      "Tienda de demostración con compra simulada y panel para el dueño.",
    locale: "es_CL",
    type: "website",
  },
};
export const viewport: Viewport = { themeColor: "#0b6a4a" };

function Brand() {
  return (
    <Link href="/" className="brand">
      <svg viewBox="0 0 34 24" width="34" height="24" aria-hidden>
        <path className="brand-tape" d="M0 5h34v14H0z" />
        <path d="M5 5v8M11 5v5M17 5v8M23 5v5M29 5v8" strokeWidth="2" />
      </svg>
      TiendaNova
    </Link>
  );
}

function Portafolio({ className }: { className?: string }) {
  return (
    <a
      className={className}
      href="https://gervasio.sbs/#tiendanova"
      title="Volver al portafolio de Gervasio Torres"
    >
      Portafolio
    </a>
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
              {(user?.role === "ADMIN" || user?.role === "DEMO") && (
                <Link href="/admin">Trastienda</Link>
              )}
              <Link href={user ? "/cuenta" : "/entrar"}>
                {user ? "Mi cuenta" : "Entrar"}
              </Link>
              <CartLink saved={cart?._sum.quantity ?? 0} />
              <Portafolio className="solo-ancho" />
            </nav>
          </div>
        </header>
        {user?.temporary && (
          <DemoBar
            role={user.role === "DEMO" ? "dueno" : "cliente"}
            account={user.id}
          />
        )}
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
              <Link href="/#mesa">Armar tu escritorio</Link>
              <Link href="/panel-demo">Trastienda del dueño</Link>
              <Portafolio />
              {user && (
                <form action={logout}>
                  <button className="link">Cerrar sesión</button>
                </form>
              )}
            </nav>
          </div>
        </footer>
      </body>
    </html>
  );
}
