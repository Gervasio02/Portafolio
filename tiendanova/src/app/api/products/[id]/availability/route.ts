import { visibleTo } from "@/lib/access";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/session";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const headers = { "Cache-Control": "no-store" };
  const { id } = await params;
  const variantId = new URL(request.url).searchParams.get("variant") || "base";
  if (id.length > 40 || variantId.length > 40)
    return Response.json(
      { error: "Producto no disponible" },
      { status: 404, headers },
    );
  const user = await currentUser();
  const product = await db.product.findFirst({
    where: { id, ...visibleTo(user?.id ?? null) },
    select: {
      stock: true,
      variants: {
        where: { id: variantId, active: true },
        select: { stock: true },
      },
    },
  });
  const stock =
    variantId === "base" ? product?.stock : product?.variants[0]?.stock;
  return Response.json({ stock: stock ?? 0 }, { headers });
}
