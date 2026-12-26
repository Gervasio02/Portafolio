-- Aditiva. Indica si la línea descontó stock, para reponer solo lo descontado.
-- Lo ya vendido sí lo hizo: por eso parte en true.
ALTER TABLE "OrderItem" ADD COLUMN "tookStock" BOOLEAN NOT NULL DEFAULT true;

-- Los pedidos de ejemplo se crearon sin descontar unidades.
UPDATE "OrderItem" i SET "tookStock" = false
  FROM "Order" o JOIN "User" u ON u.id = o."userId"
  WHERE o.id = i."orderId" AND u.sample;
