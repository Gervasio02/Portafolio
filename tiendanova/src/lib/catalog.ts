import { Prisma } from "@prisma/client";
import { db } from "./db";
import { filterSchema } from "./validation";
import { visibleTo } from "./access";
import { restockDemo } from "./samples";

const pageSize = 9;

const plain = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** Ids cuyo nombre o descripción contiene todas las palabras, con o sin tildes. */
export async function searchProducts(query: string) {
  const words = plain(query).split(/\s+/).filter(Boolean).slice(0, 8);
  if (!words.length) return undefined;
  const conditions = words.map(
    (word) =>
      Prisma.sql`strpos(translate(lower("name" || ' ' || "description"), 'áéíóúüñ', 'aeiouun'), ${word}) > 0`,
  );
  const rows = await db.$queryRaw<
    { id: string }[]
  >`SELECT id FROM "Product" WHERE ${Prisma.join(conditions, " AND ")} LIMIT 500`;
  return { in: rows.map((row) => row.id) };
}

export async function loadCatalog(
  search: Record<string, string | string[] | undefined>,
  userId: string | null,
) {
  await restockDemo(db);
  const raw = Object.fromEntries(
    Object.entries(search).map(([key, value]) => [
      key,
      Array.isArray(value) ? value[0] : value,
    ]),
  );
  const filters = filterSchema.parse(raw);
  const limits =
    filters.min !== undefined &&
    filters.max !== undefined &&
    filters.min > filters.max
      ? { gte: filters.max, lte: filters.min }
      : { gte: filters.min, lte: filters.max };
  const where: Prisma.ProductWhereInput = {
    ...visibleTo(userId),
    category: filters.category,
    price: limits,
    id: await searchProducts(filters.q),
  };
  const ordering: Record<
    typeof filters.sort,
    Prisma.ProductOrderByWithRelationInput
  > = {
    recent: { createdAt: "desc" },
    "price-asc": { price: "asc" },
    "price-desc": { price: "desc" },
    name: { name: "asc" },
  };
  const count = await db.product.count({ where });
  const totalPages = Math.max(1, Math.ceil(count / pageSize));
  const page = Math.min(filters.page, totalPages);
  const products = await db.product.findMany({
    where,
    orderBy: [ordering[filters.sort], { id: "asc" }],
    take: pageSize,
    skip: (page - 1) * pageSize,
    include: {
      variants: {
        where: { active: true },
        select: { priceAdjustment: true, stock: true },
      },
    },
  });
  return { products, filters, count, page, totalPages };
}
