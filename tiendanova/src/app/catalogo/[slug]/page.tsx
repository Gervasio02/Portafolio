import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { AddProduct } from "@/components/add-product";
import { DeskButton } from "@/components/desk-button";
import { Plans } from "@/components/plans";
import { visibleTo } from "@/lib/access";
import { db } from "@/lib/db";
import { offer } from "@/lib/commerce";
import { cm, defaultDrawing, pieceOf } from "@/lib/pieces";
import { currentUser } from "@/lib/session";
import { categoryNames } from "@/lib/validation";

type Props = { params: Promise<{ slug: string }> };

const loadProduct = cache(async (slug: string) => {
  const user = await currentUser();
  return db.product.findFirst({
    where: { slug, ...visibleTo(user?.id ?? null) },
    include: {
      variants: {
        where: { active: true },
        orderBy: [{ name: "asc" }, { id: "asc" }],
        select: { id: true, name: true, priceAdjustment: true, stock: true },
      },
    },
  });
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = await loadProduct((await params).slug);
  return product
    ? {
        title: product.name,
        description: product.description,
        openGraph: {
          title: product.name,
          description: product.description,
          locale: "es_CL",
        },
      }
    : { title: "Producto no disponible" };
}

export default async function ProductPage({ params }: Props) {
  const [product, user] = await Promise.all([
    params.then(({ slug }) => loadProduct(slug)),
    currentUser(),
  ]);
  if (!product) notFound();
  const { art, size } = pieceOf(product);
  const { stock } = offer(product);
  return (
    <section className="wrap page sheet item">
      <nav aria-label="Ruta" className="crumbs">
        <Link href="/#catalogo">Catálogo</Link>
        <Link href={`/?category=${product.category}#catalogo`}>
          {categoryNames[product.category]}
        </Link>
      </nav>
      <div className="detail-grid">
        <div>
          <Plans art={art} size={size} name={product.name} />
          {size && stock > 0 && !product.ownerId && (
            <DeskButton
              slug={product.slug}
              name={product.name}
              size={size}
              stock={stock}
            />
          )}
        </div>
        <div className="detail-copy">
          <h1>{product.name}</h1>
          <p>{product.description}</p>
          {size ? (
            <dl className="sizes">
              <div>
                <dt>Ancho</dt>
                <dd>{cm(size.width)} cm</dd>
              </div>
              <div>
                <dt>Fondo</dt>
                <dd>{cm(size.depth)} cm</dd>
              </div>
              <div>
                <dt>Alto</dt>
                <dd>{cm(size.height)} cm</dd>
              </div>
            </dl>
          ) : (
            <p className="muted">
              Todavía no tiene medidas, así que no se puede probar en la mesa.
              Se compra igual que los demás.
            </p>
          )}
          {product.ownerId && (
            <p className="notice info">
              Este producto es tuyo y nadie más lo ve.{" "}
              <Link href={`/admin/productos/${product.id}`}>Editarlo</Link>
            </p>
          )}
          <AddProduct
            key={product.id}
            product={{
              productId: product.id,
              slug: product.slug,
              name: product.name,
              image: product.images[0] ?? defaultDrawing,
              price: product.price,
              stock: product.stock,
              variantId: "base",
            }}
            variants={product.variants}
            isSignedIn={!!user}
          />
          <p className="small muted">
            Producto ficticio, dibujado a escala. El pago es simulado.
          </p>
        </div>
      </div>
    </section>
  );
}
