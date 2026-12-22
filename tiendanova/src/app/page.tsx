import Image from "next/image";
import Link from "next/link";
import { loadCatalog } from "@/lib/catalog";
import { categories, categoryNames } from "@/lib/validation";
import { offer } from "@/lib/commerce";
import { money } from "@/lib/money";
import { fallbackImage } from "@/lib/images";
import { currentUser } from "@/lib/session";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

// Piezas sobre el tapete de la portada, en el orden de sus posiciones en CSS.
const matSlugs = [
  "teclado-forma",
  "audifonos-modo",
  "mouse-trazo",
  "cuaderno-mapa",
  "lampara-aura",
];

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
        where: { slug: { in: matSlugs }, active: true, ownerId: null },
        select: { slug: true, name: true, price: true, images: true },
      }),
    ]);
  const onMat = matSlugs.flatMap((slug) =>
    found.filter((product) => product.slug === slug),
  );
  const hasPrice = filters.min !== undefined || filters.max !== undefined;
  const filtered = !!filters.q || !!filters.category || hasPrice;
  return (
    <>
      <section className="mat" aria-labelledby="hero-title">
        <div className="wrap">
          <div className="mat-copy">
            <h1 id="hero-title">Arma tu escritorio, pieza por pieza</h1>
            <p>
              Teclados, lámparas y accesorios de una tienda ficticia. Compra con
              un pago simulado y sigue el pedido hasta la entrega.
            </p>
            <div className="row">
              <Link href="#catalogo" className="button tape">
                Ver catálogo
              </Link>
              <Link href="/panel-demo" className="button on-mat">
                Probar el panel del dueño
              </Link>
            </div>
          </div>
          <ul className="mat-items">
            {onMat.map((product, index) => (
              <li key={product.slug} className={`piece-${product.slug}`}>
                <Link href={`/catalogo/${product.slug}`}>
                  <Image
                    src={product.images[0] ?? fallbackImage}
                    alt=""
                    fill
                    preload={index < 2}
                    sizes="(min-width: 900px) 24vw, 45vw"
                  />
                  <span className="tag">
                    <span>{product.name}</span>
                    <strong>{money(product.price)}</strong>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section
        className="wrap catalog"
        id="catalogo"
        aria-labelledby="catalog-title"
      >
        <div className="heading">
          <h2 id="catalog-title">Catálogo</h2>
          <p className="muted" role="status">
            {count === 1 ? "1 producto" : `${count} productos`}
            {filters.q && ` para «${filters.q}»`}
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
          <ul className="product-grid">
            {products.map((product) => {
              const { from, varies, stock } = offer(product);
              return (
                <li key={product.id}>
                  <Link href={`/catalogo/${product.slug}`} className="product">
                    <span className="product-photo">
                      <Image
                        src={product.images[0] ?? fallbackImage}
                        alt=""
                        fill
                        sizes="(min-width: 1000px) 31vw, 48vw"
                      />
                      {stock === 0 && <span className="flag">Agotado</span>}
                      {product.ownerId && (
                        <span className="flag own">Solo tú lo ves</span>
                      )}
                    </span>
                    <h3>{product.name}</h3>
                    <span className="product-price">
                      {varies && <small>Desde </small>}
                      {money(from)}
                    </span>
                    {stock > 0 && stock <= 5 && (
                      <span className="product-note">
                        {stock === 1
                          ? "Queda 1 unidad"
                          : `Quedan ${stock} unidades`}
                      </span>
                    )}
                  </Link>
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
      <section className="tour" aria-labelledby="tour-title">
        <div className="wrap">
          <h2 id="tour-title">Pruébala desde los dos lados del mostrador</h2>
          <div className="tour-grid">
            <div>
              <h3>Como cliente</h3>
              <ol>
                <li>Agrega algo al carrito, sin crear cuenta todavía.</li>
                <li>
                  Regístrate con datos inventados y guarda una dirección de
                  prueba.
                </li>
                <li>Elige si el pago simulado se aprueba o se rechaza.</li>
                <li>Sigue el pedido, cancélalo o pide una devolución.</li>
              </ol>
              <Link href="#catalogo" className="button">
                Elegir un producto
              </Link>
            </div>
            <div>
              <h3>Como dueño de la tienda</h3>
              <ol>
                <li>Abre el panel con un clic, sin registrarte.</li>
                <li>Despacha tu pedido de práctica y mira cómo avanza.</li>
                <li>Crea un producto: solo tú lo verás en la tienda.</li>
                <li>Revisa ventas, stock bajo y clientes de ejemplo.</li>
              </ol>
              <Link href="/panel-demo" className="button">
                Conocer el panel
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
