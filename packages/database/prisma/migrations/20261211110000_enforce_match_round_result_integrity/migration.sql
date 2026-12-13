/*
  Warnings:

  - A unique constraint covering the columns `[id,matchId]` on the table `MatchParticipant` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[id,matchId]` on the table `MatchRound` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `matchId` to the `MatchRoundResult` table without a default value. This is not possible if the table is not empty.

*/
-- DropForeignKey
ALTER TABLE "MatchRoundResult" DROP CONSTRAINT "MatchRoundResult_participantId_fkey";

-- DropForeignKey
ALTER TABLE "MatchRoundResult" DROP CONSTRAINT "MatchRoundResult_roundId_fkey";

-- AlterTable
ALTER TABLE "MatchRoundResult" ADD COLUMN     "matchId" TEXT NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "MatchParticipant_id_matchId_key" ON "MatchParticipant"("id", "matchId");

-- CreateIndex
CREATE UNIQUE INDEX "MatchRound_id_matchId_key" ON "MatchRound"("id", "matchId");

-- AddForeignKey
ALTER TABLE "MatchRoundResult" ADD CONSTRAINT "MatchRoundResult_roundId_matchId_fkey" FOREIGN KEY ("roundId", "matchId") REFERENCES "MatchRound"("id", "matchId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchRoundResult" ADD CONSTRAINT "MatchRoundResult_participantId_matchId_fkey" FOREIGN KEY ("participantId", "matchId") REFERENCES "MatchParticipant"("id", "matchId") ON DELETE CASCADE ON UPDATE CASCADE;
