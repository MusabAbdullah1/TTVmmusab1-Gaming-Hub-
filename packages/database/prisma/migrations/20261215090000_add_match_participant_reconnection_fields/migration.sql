ALTER TABLE "MatchParticipant"
ADD COLUMN "disconnectedAt" TIMESTAMP(3),
ADD COLUMN "reconnectExpiresAt" TIMESTAMP(3);