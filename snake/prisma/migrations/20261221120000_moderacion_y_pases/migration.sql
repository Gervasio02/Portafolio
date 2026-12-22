-- Solo agrega columnas opcionales o con valor por defecto: las filas existentes
-- quedan válidas y la versión anterior de la API puede seguir escribiendo
-- mientras se despliega la nueva.

-- AlterTable
ALTER TABLE "User" ADD COLUMN "role" TEXT NOT NULL DEFAULT 'player',
ADD COLUMN "alias" TEXT,
ADD COLUMN "blockedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Game" ADD COLUMN "rules" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "ticketId" TEXT,
ADD COLUMN "daily" TEXT,
ADD COLUMN "flags" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "reviewedAt" TIMESTAMP(3),
ADD COLUMN "hiddenAt" TIMESTAMP(3),
ADD COLUMN "hiddenReason" TEXT;

-- CreateTable
CREATE TABLE "ModerationLog" (
    "id" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "targetName" TEXT NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ModerationLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ModerationLog_createdAt_idx" ON "ModerationLog"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Game_ticketId_key" ON "Game"("ticketId");

-- CreateIndex
CREATE INDEX "Game_daily_score_idx" ON "Game"("daily", "score");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");
