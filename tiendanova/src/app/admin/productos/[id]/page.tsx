import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ProductForm,
  StockForm,
  VariantForm,
  VisibilityForm,
} from "@/components/admin-forms";
import { panelProducts } from "@/lib/access";
import { dateTime } from "@/lib/dates";
import { db } from "@/lib/db";
import { money } from "@/lib/money";
import { requirePanel } from "@/lib/session";
import { stockReasonNames } from "@/lib/validation";

export const metadata: Metadata = { title: "Producto" };

export default async function AdminProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ creado?: string }>;
}) {
  const [panel, { id }, { creado }] = await Promise.all([
    requirePanel(),
    params,
    searchParams,
  ]);
  const product = await db.product.findFirst({
    where: { id, ...panelProducts(panel) },
    include: { variants: { orderBy: [{ name: "asc" }, { id: "asc" }] } },
  });
  if (!product) notFound();
  const editable = !panel.demo || product.ownerId === panel.userId;
  // El historial de la tienda incluye compras de otros visitantes.
  const movements = editable
    ? await db.stockMovement.findMany({
        where: { productId: id },
        orderBy: { createdAt: "desc" },
        take: 15,
      })
    : [];
  const { variants, ...plain } = product;
  const places = [
    { id: "base", name: "Estándar", stock: product.stock },
    ...variants,
  ];
  const names = new Map(places.map((place) => [place.id, place.name]));
  return (
    <>
      <nav aria-label="Ruta" className="crumbs">
        <Link href="/admin/productos">Productos</Link>
      </nav>
      <div className="heading">
        <div>
          <h1>{product.name}</h1>
          <p className="muted">
            {product.active ? (
              <Link href={`/catalogo/${product.slug}`}>Ver en la tienda</Link>
            ) : (
              "Archivado: no aparece en la tienda"
            )}
          </p>
        </div>
        {editable && <VisibilityForm id={product.id} active={product.active} />}
      </div>
      {editable && movements.some(({ reason }) => reason === "RESTOCK") && (
        <span hidden data-hecho="stock-repuesto" />
      )}
      {creado === "1" && (
        <p role="status" className="notice good">
          Producto creado. Ahora puedes agregarle variantes.
        </p>
      )}
      {!editable && (
        <p className="notice info">
          Este producto es de la tienda y en la demostración solo se mira.{" "}
          <Link href="/admin/productos/nuevo">Crea uno tuyo</Link> para probar
          la edición, el stock y las variantes.
        </p>
      )}
      <div className="split even">
        <section aria-labelledby="stock-title" className="block">
          <h2 id="stock-title">Stock</h2>
          <ul className="rows">
            {places
              .filter(
                (place) =>
                  place.id !== "base" || !variants.length || place.stock > 0,
              )
              .map((place) => (
                <li key={place.id} className="line">
                  <span>{place.name}</span>
                  <strong>{place.stock}</strong>
                </li>
              ))}
          </ul>
          {editable && <StockForm productId={product.id} places={places} />}
          {movements.length > 0 && (
            <details className="fold">
              <summary>Últimos movimientos</summary>
              <ul className="rows small">
                {movements.map((movement) => (
                  <li key={movement.id} className="line">
                    <span>
                      {stockReasonNames[movement.reason]}
                      {variants.length > 0 &&
                        `, ${names.get(movement.variantId ?? "base") ?? "variante"}`}
                      {movement.note && `: ${movement.note}`}
                      <span className="muted">
                        {dateTime(movement.createdAt)}
                      </span>
                    </span>
                    <span>
                      <strong>
                        {movement.delta > 0
                          ? `+${movement.delta}`
                          : `−${Math.abs(movement.delta)}`}
                      </strong>
                      <span className="muted">quedaron {movement.balance}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <h2>Variantes</h2>
          {!variants.length && (
            <p className="muted">
              Úsalas para colores, tamaños o versiones con precio y stock
              propios.
            </p>
          )}
          {variants.map((variant) =>
            editable ? (
              <details key={variant.id} className="fold">
                <summary>
                  {variant.name} ({variant.sku})
                  {!variant.active && (
                    <span className="mark">Fuera de venta</span>
                  )}
                </summary>
                <VariantForm productId={product.id} variant={variant} />
              </details>
            ) : (
              <p key={variant.id}>
                {variant.name}: {money(product.price + variant.priceAdjustment)}
              </p>
            ),
          )}
          {editable && (
            <details className="fold">
              <summary>Agregar variante</summary>
              <VariantForm productId={product.id} />
            </details>
          )}
        </section>
        <section aria-labelledby="data-title" className="block">
          <h2 id="data-title">Ficha</h2>
          {editable ? (
            <ProductForm product={plain} demo={panel.demo} />
          ) : (
            <>
              <p>{product.description}</p>
              <p>
                <strong>{money(product.price)}</strong>
              </p>
            </>
          )}
        </section>
      </div>
    </>
  );
}
