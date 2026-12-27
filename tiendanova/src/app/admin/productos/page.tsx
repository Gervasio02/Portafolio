import type { Metadata } from "next";
import Link from "next/link";
import { panelProducts } from "@/lib/access";
import { searchProducts } from "@/lib/catalog";
import { offer } from "@/lib/commerce";
import { db } from "@/lib/db";
import { footprint, pieceOf } from "@/lib/pieces";
import { Thumb } from "@/components/thumb";
import { money } from "@/lib/money";
import { requirePanel } from "@/lib/session";

export const metadata: Metadata = { title: "Productos" };
const views = {
  todos: "Todos",
  bajo: "Stock bajo",
  archivados: "Archivados",
} as const;

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; ver?: string }>;
}) {
  const [panel, search] = await Promise.all([requirePanel(), searchParams]);
  const q = typeof search.q === "string" ? search.q.trim().slice(0, 60) : "";
  const view =
    search.ver === "bajo" || search.ver === "archivados" ? search.ver : "todos";
  const found = await db.product.findMany({
    where: { ...panelProducts(panel), id: await searchProducts(q) },
    orderBy: [
      { ownerId: { sort: "asc", nulls: "last" } },
      { active: "desc" },
      { name: "asc" },
    ],
    take: 300,
    include: { variants: { where: { active: true } } },
  });
  const isLow = (product: (typeof found)[number]) =>
    product.active &&
    (product.variants.length
      ? product.variants.some((variant) => variant.stock <= product.minStock)
      : product.stock <= product.minStock);
  const products = found.filter((product) =>
    view === "bajo"
      ? isLow(product)
      : view === "archivados"
        ? !product.active
        : true,
  );
  return (
    <>
      <div className="heading">
        <h1>Productos</h1>
        <Link href="/admin/productos/nuevo" className="button main">
          Crear producto
        </Link>
      </div>
      <form className="filters" action="/admin/productos" role="search">
        {view !== "todos" && <input type="hidden" name="ver" value={view} />}
        <div className="field grow">
          <label htmlFor="q">Buscar por nombre o descripción</label>
          <input
            id="q"
            name="q"
            type="search"
            maxLength={60}
            defaultValue={q}
          />
        </div>
        <button className="button">Buscar</button>
      </form>
      <nav className="tabs" aria-label="Filtrar productos">
        {Object.entries(views).map(([key, label]) => (
          <Link
            key={key}
            href={`/admin/productos?${new URLSearchParams({ ...(key !== "todos" && { ver: key }), ...(q && { q }) })}`}
            aria-current={view === key ? "page" : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
      {products.length ? (
        <ul className="rows">
          {products.map((product) => {
            const { from, varies, stock } = offer(product);
            const { size } = pieceOf(product);
            return (
              <li key={product.id} data-product-slug={product.slug}>
                <Link
                  href={`/admin/productos/${product.id}`}
                  className="line product-line"
                  data-guia={
                    panel.demo && product.ownerId === panel.userId
                      ? "producto-propio"
                      : undefined
                  }
                >
                  <Thumb slug={product.slug} image={product.images[0]} />
                  <span>
                    <strong>{product.name}</strong>
                    {product.ownerId && <span className="mark own">Tuyo</span>}
                    {!product.active && <span className="mark">Archivado</span>}
                    <span className="small muted">
                      {varies && "Desde "}
                      {money(from)}
                      {size && `, ${footprint(size)}`}
                      {product.variants.length > 0 &&
                        `, ${product.variants.length} ${product.variants.length === 1 ? "variante" : "variantes"}`}
                    </span>
                  </span>
                  <span className={isLow(product) ? "bad-text" : ""}>
                    {stock} {stock === 1 ? "unidad" : "unidades"}
                    {isLow(product) && (
                      <span className="small">Stock bajo</span>
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="empty">
          <p>
            {q
              ? `Ningún producto coincide con «${q}».`
              : view === "bajo"
                ? "Ningún producto está bajo su nivel de aviso."
                : view === "archivados"
                  ? "No hay productos archivados."
                  : "Todavía no hay productos."}
          </p>
        </div>
      )}
    </>
  );
}
