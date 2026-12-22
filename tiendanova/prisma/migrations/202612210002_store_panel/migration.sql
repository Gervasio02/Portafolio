-- Todo es aditivo: columnas con valor por defecto o que aceptan NULL.
CREATE TYPE "StockReason" AS ENUM ('INITIAL', 'SALE', 'CANCELLATION', 'RETURN', 'RESTOCK', 'ADJUSTMENT');
CREATE TYPE "Actor" AS ENUM ('CUSTOMER', 'STORE', 'SYSTEM');

ALTER TABLE "User" ADD COLUMN "temporary" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "sample" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Product" ADD COLUMN "ownerId" TEXT,
  ADD COLUMN "minStock" INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN "restockTo" INTEGER,
  ADD COLUMN "restockedAt" TIMESTAMP(3);
ALTER TABLE "Product" ADD CONSTRAINT "Product_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "Product_ownerId_idx" ON "Product"("ownerId");

ALTER TABLE "Order" ADD COLUMN "carrier" TEXT,
  ADD COLUMN "trackingCode" TEXT;
CREATE INDEX "Order_status_createdAt_idx" ON "Order"("status", "createdAt");

CREATE TABLE "OrderEvent" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "status" "Status" NOT NULL,
    "actor" "Actor" NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OrderEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "OrderEvent_orderId_createdAt_idx" ON "OrderEvent"("orderId", "createdAt");
ALTER TABLE "OrderEvent" ADD CONSTRAINT "OrderEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "variantId" TEXT,
    "delta" INTEGER NOT NULL,
    "balance" INTEGER NOT NULL,
    "reason" "StockReason" NOT NULL,
    "note" TEXT,
    "orderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "StockMovement_productId_createdAt_idx" ON "StockMovement"("productId", "createdAt");
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Los pedidos anteriores conservan las dos fechas que sí se conocen.
INSERT INTO "OrderEvent" ("id", "orderId", "status", "actor", "createdAt")
  SELECT gen_random_uuid()::text, "id", 'PAID', 'CUSTOMER', "createdAt" FROM "Order";
INSERT INTO "OrderEvent" ("id", "orderId", "status", "actor", "createdAt")
  SELECT gen_random_uuid()::text, "orderId", 'RETURN_REQUESTED', 'CUSTOMER', "requestedAt" FROM "ReturnRequest";

-- El catálogo inicial de la demo se repone solo una vez al día, para que las
-- compras de los visitantes no dejen la tienda vacía.
UPDATE "Product" SET "restockTo" = v.units
  FROM (VALUES ('lampara-aura', 15), ('teclado-forma', 12), ('audifonos-modo', 8), ('mouse-trazo', 18),
               ('cuaderno-mapa', 24), ('portatil-studio', 3), ('set-escritorio-linea', 10), ('lampara-bruma', 7)) AS v(slug, units)
  WHERE "Product"."slug" = v.slug;

-- NOT VALID: rige para todo lo nuevo sin rechazar filas antiguas al desplegar.
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_stock_nonnegative" CHECK ("stock" >= 0) NOT VALID;
ALTER TABLE "Product" ADD CONSTRAINT "Product_stock_settings" CHECK ("minStock" >= 0 AND ("restockTo" IS NULL OR "restockTo" > 0)) NOT VALID;
