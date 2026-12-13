-- CreateEnum
CREATE TYPE "ProcessedCommandStatus" AS ENUM ('PROCESSING', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "ProcessedCommand" (
    "id" TEXT NOT NULL,
    "commandId" TEXT NOT NULL,
    "commandType" TEXT NOT NULL,
    "matchId" TEXT,
    "payloadHash" TEXT NOT NULL,
    "status" "ProcessedCommandStatus" NOT NULL DEFAULT 'PROCESSING',
    "result" JSONB,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "ProcessedCommand_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProcessedCommand_commandId_key" ON "ProcessedCommand"("commandId");

-- CreateIndex
CREATE INDEX "ProcessedCommand_matchId_createdAt_idx" ON "ProcessedCommand"("matchId", "createdAt");

-- CreateIndex
CREATE INDEX "ProcessedCommand_status_createdAt_idx" ON "ProcessedCommand"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "ProcessedCommand" ADD CONSTRAINT "ProcessedCommand_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "GameMatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
