-- Cuentas: rol global, bloqueo, cuentas ficticias y espacios temporales de demo.
CREATE TYPE "AccountRole" AS ENUM ('USER', 'ADMIN');
ALTER TABLE "User" ADD COLUMN "accountRole" "AccountRole" NOT NULL DEFAULT 'USER';
ALTER TABLE "User" ADD COLUMN "disabledAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "lastLoginAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "passwordChangedAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "readOnly" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "expiresAt" TIMESTAMP(3);
CREATE INDEX "User_expiresAt_idx" ON "User"("expiresAt");

-- Las cuentas de demostración que ya existen se marcan sin tocar sus tableros.
UPDATE "User" SET "isDemo" = true WHERE "email" IN ('demo@taskflow.example', 'equipo@taskflow.example');
UPDATE "User" SET "readOnly" = true WHERE "email" = 'demo@taskflow.example';

CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");
CREATE INDEX "Activity_boardId_createdAt_idx" ON "Activity"("boardId", "createdAt");

CREATE TABLE "AdminEvent" (
 "id" UUID NOT NULL,
 "actorId" UUID,
 "actorName" VARCHAR(80) NOT NULL DEFAULT 'Servidor',
 "action" VARCHAR(40) NOT NULL,
 "detail" VARCHAR(400) NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "AdminEvent_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "AdminEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "AdminEvent_createdAt_idx" ON "AdminEvent"("createdAt");
