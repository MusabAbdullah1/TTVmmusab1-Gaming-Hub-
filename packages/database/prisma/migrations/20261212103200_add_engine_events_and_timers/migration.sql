-- CreateEnum
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'PROCESSED', 'FAILED');

-- CreateEnum
CREATE TYPE "EventProcessingStatus" AS ENUM ('PROCESSING', 'PROCESSED', 'FAILED');

-- CreateEnum
CREATE TYPE "TimerType" AS ENUM ('MATCH_TIMER', 'ROUND_TIMER', 'PLAYER_TIMER', 'RECONNECT_TIMER', 'CUSTOM_TIMER');

-- CreateEnum
CREATE TYPE "TimerStatus" AS ENUM ('SCHEDULED', 'RUNNING', 'PAUSED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MatchTimerEventType" AS ENUM ('STARTED', 'PAUSED', 'RESUMED', 'EXTENDED', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "OutboxEvent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventVersion" INTEGER NOT NULL,
    "aggregateVersion" INTEGER NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "matchId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "nextAttemptAt" TIMESTAMP(3),
    "lockedAt" TIMESTAMP(3),
    "processedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OutboxEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProcessedEvent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "handlerKey" TEXT NOT NULL,
    "status" "EventProcessingStatus" NOT NULL DEFAULT 'PROCESSING',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "lockExpiresAt" TIMESTAMP(3),
    "claimToken" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "lastError" TEXT,

    CONSTRAINT "ProcessedEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchTimer" (
    "timerId" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "roundId" TEXT,
    "participantId" TEXT,
    "type" "TimerType" NOT NULL,
    "status" "TimerStatus" NOT NULL DEFAULT 'SCHEDULED',
    "durationMs" INTEGER NOT NULL,
    "startedAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "pausedAt" TIMESTAMP(3),
    "remainingMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MatchTimer_pkey" PRIMARY KEY ("timerId")
);

-- CreateTable
CREATE TABLE "MatchTimerEvent" (
    "id" TEXT NOT NULL,
    "timerId" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "eventType" "MatchTimerEventType" NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "durationMs" INTEGER,
    "remainingMs" INTEGER,
    "metadata" JSONB,

    CONSTRAINT "MatchTimerEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OutboxEvent_eventId_key" ON "OutboxEvent"("eventId");

-- CreateIndex
CREATE INDEX "OutboxEvent_status_nextAttemptAt_idx" ON "OutboxEvent"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "OutboxEvent_matchId_occurredAt_idx" ON "OutboxEvent"("matchId", "occurredAt");

-- CreateIndex
CREATE INDEX "OutboxEvent_type_occurredAt_idx" ON "OutboxEvent"("type", "occurredAt");

-- CreateIndex
CREATE INDEX "ProcessedEvent_handlerKey_status_idx" ON "ProcessedEvent"("handlerKey", "status");

-- CreateIndex
CREATE INDEX "ProcessedEvent_status_lockExpiresAt_idx" ON "ProcessedEvent"("status", "lockExpiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProcessedEvent_eventId_handlerKey_key" ON "ProcessedEvent"("eventId", "handlerKey");

-- CreateIndex
CREATE INDEX "MatchTimer_matchId_status_idx" ON "MatchTimer"("matchId", "status");

-- CreateIndex
CREATE INDEX "MatchTimer_status_endsAt_idx" ON "MatchTimer"("status", "endsAt");

-- CreateIndex
CREATE INDEX "MatchTimer_roundId_idx" ON "MatchTimer"("roundId");

-- CreateIndex
CREATE INDEX "MatchTimer_participantId_idx" ON "MatchTimer"("participantId");

-- CreateIndex
CREATE UNIQUE INDEX "MatchTimer_timerId_matchId_key" ON "MatchTimer"("timerId", "matchId");

-- CreateIndex
CREATE INDEX "MatchTimerEvent_timerId_occurredAt_idx" ON "MatchTimerEvent"("timerId", "occurredAt");

-- CreateIndex
CREATE INDEX "MatchTimerEvent_matchId_occurredAt_idx" ON "MatchTimerEvent"("matchId", "occurredAt");

-- AddForeignKey
ALTER TABLE "OutboxEvent" ADD CONSTRAINT "OutboxEvent_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "GameMatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcessedEvent" ADD CONSTRAINT "ProcessedEvent_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "OutboxEvent"("eventId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchTimer" ADD CONSTRAINT "MatchTimer_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "GameMatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchTimer" ADD CONSTRAINT "MatchTimer_roundId_matchId_fkey" FOREIGN KEY ("roundId", "matchId") REFERENCES "MatchRound"("id", "matchId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchTimer" ADD CONSTRAINT "MatchTimer_participantId_matchId_fkey" FOREIGN KEY ("participantId", "matchId") REFERENCES "MatchParticipant"("id", "matchId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchTimerEvent" ADD CONSTRAINT "MatchTimerEvent_timerId_matchId_fkey" FOREIGN KEY ("timerId", "matchId") REFERENCES "MatchTimer"("timerId", "matchId") ON DELETE RESTRICT ON UPDATE CASCADE;

