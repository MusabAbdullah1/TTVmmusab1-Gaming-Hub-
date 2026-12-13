-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('CREATED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'ABANDONED');

-- CreateEnum
CREATE TYPE "ParticipantType" AS ENUM ('ACCOUNT', 'GUEST');

-- CreateEnum
CREATE TYPE "ParticipantStatus" AS ENUM ('ACTIVE', 'COMPLETED', 'WITHDRAWN', 'DISCONNECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MatchRoundStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'SKIPPED');

-- CreateTable
CREATE TABLE "GameMatch" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "roomId" TEXT,
    "status" "MatchStatus" NOT NULL DEFAULT 'CREATED',
    "config" JSONB,
    "resultSummary" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "GameMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchParticipant" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "userId" TEXT,
    "guestId" TEXT,
    "participantType" "ParticipantType" NOT NULL,
    "status" "ParticipantStatus" NOT NULL DEFAULT 'ACTIVE',
    "displayName" TEXT NOT NULL,
    "finalScore" INTEGER NOT NULL DEFAULT 0,
    "placement" INTEGER,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "metadata" JSONB,

    CONSTRAINT "MatchParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchRound" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "roundNumber" INTEGER NOT NULL,
    "status" "MatchRoundStatus" NOT NULL DEFAULT 'PENDING',
    "startedAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "metadata" JSONB,

    CONSTRAINT "MatchRound_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchRoundResult" (
    "id" TEXT NOT NULL,
    "roundId" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,
    "scoreDelta" INTEGER NOT NULL DEFAULT 0,
    "placement" INTEGER,
    "isWinner" BOOLEAN NOT NULL DEFAULT false,
    "completedAt" TIMESTAMP(3),
    "metadata" JSONB,

    CONSTRAINT "MatchRoundResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GameMatch_gameId_status_createdAt_idx" ON "GameMatch"("gameId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "GameMatch_status_startedAt_idx" ON "GameMatch"("status", "startedAt");

-- CreateIndex
CREATE INDEX "GameMatch_roomId_createdAt_idx" ON "GameMatch"("roomId", "createdAt");

-- CreateIndex
CREATE INDEX "MatchParticipant_userId_joinedAt_idx" ON "MatchParticipant"("userId", "joinedAt");

-- CreateIndex
CREATE INDEX "MatchParticipant_guestId_joinedAt_idx" ON "MatchParticipant"("guestId", "joinedAt");

-- CreateIndex
CREATE INDEX "MatchParticipant_matchId_status_idx" ON "MatchParticipant"("matchId", "status");

-- CreateIndex
CREATE INDEX "MatchParticipant_matchId_placement_idx" ON "MatchParticipant"("matchId", "placement");

-- CreateIndex
CREATE UNIQUE INDEX "MatchParticipant_matchId_userId_key" ON "MatchParticipant"("matchId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "MatchParticipant_matchId_guestId_key" ON "MatchParticipant"("matchId", "guestId");

-- CreateIndex
CREATE INDEX "MatchRound_matchId_status_idx" ON "MatchRound"("matchId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "MatchRound_matchId_roundNumber_key" ON "MatchRound"("matchId", "roundNumber");

-- CreateIndex
CREATE INDEX "MatchRoundResult_participantId_idx" ON "MatchRoundResult"("participantId");

-- CreateIndex
CREATE UNIQUE INDEX "MatchRoundResult_roundId_participantId_key" ON "MatchRoundResult"("roundId", "participantId");

-- AddForeignKey
ALTER TABLE "GameMatch" ADD CONSTRAINT "GameMatch_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameMatch" ADD CONSTRAINT "GameMatch_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "GameRoom"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchParticipant" ADD CONSTRAINT "MatchParticipant_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "GameMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchParticipant" ADD CONSTRAINT "MatchParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchRound" ADD CONSTRAINT "MatchRound_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "GameMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchRoundResult" ADD CONSTRAINT "MatchRoundResult_roundId_fkey" FOREIGN KEY ("roundId") REFERENCES "MatchRound"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchRoundResult" ADD CONSTRAINT "MatchRoundResult_participantId_fkey" FOREIGN KEY ("participantId") REFERENCES "MatchParticipant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Enforce participant identity consistency
ALTER TABLE "MatchParticipant"
ADD CONSTRAINT "MatchParticipant_identity_check"
CHECK (
    ("participantType" = 'ACCOUNT' AND "guestId" IS NULL)
    OR
    ("participantType" = 'GUEST' AND "userId" IS NULL AND "guestId" IS NOT NULL)
);
