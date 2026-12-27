"use client";

import Link from "next/link";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <section className="wrap page narrow sheet">
      <h1>La página no cargó</h1>
      <p className="muted">
        El servidor no respondió como esperábamos. Tu carrito y tus pedidos
        siguen guardados.
      </p>
      <div className="row">
        <button className="button main" onClick={reset}>
          Volver a intentar
        </button>
        <Link href="/" className="button quiet">
          Ir al inicio
        </Link>
      </div>
    </section>
  );
}
