import Link from "next/link";
import { loadCatalog } from "@/lib/catalog";
import { categories, categoryNames } from "@/lib/validation";
import { offer } from "@/lib/commerce";
import { money } from "@/lib/money";
import {
  cm,
  defaultDrawing,
  footprint,
  measuredSlugs,
  pieceOf,
} from "@/lib/pieces";
import { DeskBuilder, type DeskProduct } from "@/components/desk-builder";
import { DeskButton } from "@/components/desk-button";
import { ScalePiece } from "@/components/scale-piece";
import { currentUser } from "@/lib/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

type Filters = {
  q: string;
  category?: string;
  min?: number;
  max?: number;
  sort: string;
};
function catalogLink(filters: Filters, page = 1) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.category) params.set("category", filters.category);
  if (filters.min !== undefined) params.set("min", String(filters.min));
  if (filters.max !== undefined) params.set("max", String(filters.max));
  if (filters.sort !== "recent") params.set("sort", filters.sort);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/${query ? `?${query}` : ""}#catalogo`;
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [search, user] = await Promise.all([searchParams, currentUser()]);
  const [{ products, filters, count, page, totalPages }, found] =
    await Promise.all([
      loadCatalog(search, user?.id ?? null),
      db.product.findMany({
        where: { slug: { in: measuredSlugs }, active: true, ownerId: null },
        include: {
          variants: {
            where: { active: true, stock: { gt: 0 } },
            orderBy: [{ name: "asc" }, { id: "asc" }],
            take: 1,
          },
        },
      }),
    ]);
  const forDesk = measuredSlugs.flatMap((slug): DeskProduct[] => {
    const product = found.find((candidate) => candidate.slug === slug);
    if (!product) return [];
    // Si la versión estándar no tiene stock, se ofrece la primera variante.
    const variant = product.stock ? undefined : product.variants[0];
    return [
      {
        productId: product.id,
        slug,
        name: product.name,
        image: product.images[0] ?? defaultDrawing,
        variantId: variant?.id ?? "base",
        variantName: variant?.name,
        price: product.price + (variant?.priceAdjustment ?? 0),
        stock: variant?.stock ?? product.stock,
        light: product.category === "LIGHTING",
      },
    ];
  });
  const hasPrice = filters.min !== undefined || filters.max !== undefined;
  const filtered = !!filters.q || !!filters.category || hasPrice;
  return (
    <>
      <DeskBuilder products={forDesk} signedIn={!!user} />
      <section
        className="wrap sheet catalog"
        id="catalogo"
        aria-labelledby="catalog-title"
      >
        <div className="heading">
          <h2 id="catalog-title">Catálogo</h2>
          <p className="muted" role="status">
            {count === 1 ? "1 producto" : `${count} productos`}
            {filters.q && ` para «${filters.q}»`}, dibujados a la misma escala
          </p>
        </div>
        <nav className="tabs" aria-label="Accesos por categoría">
          <Link
            href={catalogLink({ ...filters, category: undefined })}
            aria-current={!filters.category ? "page" : undefined}
          >
            Todo
          </Link>
          {categories.map((category) => (
            <Link
              key={category}
              href={catalogLink({ ...filters, category })}
              aria-current={filters.category === category ? "page" : undefined}
            >
              {categoryNames[category]}
            </Link>
          ))}
        </nav>
        {/* La clave obliga a repintar los campos cuando cambian los filtros. */}
        <form
          className="filters"
          action="/#catalogo"
          role="search"
          key={catalogLink(filters)}
        >
          {filters.category && (
            <input type="hidden" name="category" value={filters.category} />
          )}
          <div className="field grow">
            <label htmlFor="q">Buscar productos</label>
            <input
              id="q"
              name="q"
              type="search"
              maxLength={100}
              placeholder="Lámpara, teclado, cuaderno"
              defaultValue={filters.q}
            />
          </div>
          <div className="field">
            <label htmlFor="sort">Orden</label>
            <select id="sort" name="sort" defaultValue={filters.sort}>
              <option value="recent">Más recientes</option>
              <option value="price-asc">Menor precio</option>
              <option value="price-desc">Mayor precio</option>
              <option value="name">Nombre</option>
            </select>
          </div>
          <div className="field price">
            <label htmlFor="min">Precio desde</label>
            <input
              id="min"
              name="min"
              type="number"
              inputMode="numeric"
              min="0"
              placeholder="0"
              defaultValue={filters.min}
            />
          </div>
          <div className="field price">
            <label htmlFor="max">Hasta</label>
            <input
              id="max"
              name="max"
              type="number"
              inputMode="numeric"
              min="0"
              placeholder="Sin tope"
              defaultValue={filters.max}
            />
          </div>
          <button className="button">Filtrar</button>
          {filtered && (
            <Link href="/#catalogo" className="button quiet">
              Quitar filtros
            </Link>
          )}
        </form>
        {products.length ? (
          <ul className="product-list">
            {products.map((product) => {
              const { from, varies, stock } = offer(product);
              const { art, size } = pieceOf(product);
              return (
                <li key={product.id}>
                  <Link href={`/catalogo/${product.slug}`} className="product">
                    <ScalePiece art={art} />
                    <div className="product-copy">
                      <h3>{product.name}</h3>
                      <span className="measure">
                        {size
                          ? `${footprint(size)} en la mesa, ${cm(size.height)} cm de alto`
                          : "Sin medidas todavía"}
                      </span>
                      <span className="product-price">
                        {varies && <small>Desde </small>}
                        {money(from)}
                      </span>
                      {stock === 0 ? (
                        <span className="product-note">Agotado</span>
                      ) : (
                        stock <= 5 && (
                          <span className="product-note">
                            {stock === 1
                              ? "Queda 1 unidad"
                              : `Quedan ${stock} unidades`}
                          </span>
                        )
                      )}
                      {product.ownerId && (
                        <span className="mark own">Solo tú lo ves</span>
                      )}
                    </div>
                  </Link>
                  {size && stock > 0 && !product.ownerId && (
                    <DeskButton
                      slug={product.slug}
                      name={product.name}
                      size={size}
                      stock={stock}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="empty">
            <h3>Nada coincide con tu búsqueda</h3>
            <p>
              {hasPrice
                ? "Amplía el rango de precio o busca otra palabra."
                : "Prueba con una palabra más corta, por ejemplo «lámpara»."}
            </p>
            <Link href="/#catalogo" className="button">
              Ver todo el catálogo
            </Link>
          </div>
        )}
        {totalPages > 1 && (
          <nav className="pagination" aria-label="Paginación del catálogo">
            {page > 1 && (
              <Link className="button" href={catalogLink(filters, page - 1)}>
                Anterior
              </Link>
            )}
            <span>
              Página {page} de {totalPages}
            </span>
            {page < totalPages && (
              <Link className="button" href={catalogLink(filters, page + 1)}>
                Siguiente
              </Link>
            )}
          </nav>
        )}
      </section>
      <section className="wrap sides" aria-labelledby="tour-title">
        <h2 id="tour-title">La tienda tiene dos lados</h2>
        <p>
          Entra con un usuario de demostración y una guía corta te acompaña:
          compra como cliente, o pasa detrás del mesón y despacha como dueño.
        </p>
        <Link href="/entrar" className="button tape">
          Elegir un lado del mesón
        </Link>
      </section>
    </>
  );
}
