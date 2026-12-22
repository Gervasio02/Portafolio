import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { AddProduct } from "@/components/add-product";
import { Gallery } from "@/components/gallery";
import { visibleTo } from "@/lib/access";
import { db } from "@/lib/db";
import { fallbackImage } from "@/lib/images";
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
  return (
    <section className="wrap page">
      <nav aria-label="Ruta" className="crumbs">
        <Link href="/#catalogo">Catálogo</Link>
        <Link href={`/?category=${product.category}#catalogo`}>
          {categoryNames[product.category]}
        </Link>
      </nav>
      <div className="detail-grid">
        <Gallery images={product.images} name={product.name} />
        <div className="detail-copy">
          <h1>{product.name}</h1>
          <p>{product.description}</p>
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
              image: product.images[0] ?? fallbackImage,
              price: product.price,
              stock: product.stock,
              variantId: "base",
            }}
            variants={product.variants}
            isSignedIn={!!user}
          />
          <p className="small muted">
            Producto ficticio. La foto es ilustrativa y el pago es simulado.
          </p>
        </div>
      </div>
    </section>
  );
}
