/*
  Warnings:

  - A unique constraint covering the columns `[currentVersionId]` on the table `Game` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `configVersion` to the `GameMatch` table without a default value. This is not possible if the table is not empty.
  - Added the required column `gameVersion` to the `GameMatch` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "Game" ADD COLUMN     "currentVersionId" TEXT;

-- AlterTable
ALTER TABLE "GameMatch" ADD COLUMN     "aggregateVersion" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "configVersion" TEXT NOT NULL,
ADD COLUMN     "gameVersion" TEXT NOT NULL;

-- CreateTable
CREATE TABLE "GameVersion" (
    "id" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "configVersion" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMP(3),

    CONSTRAINT "GameVersion_pkey" PRIMARY KEY ("id")
);



-- CreateIndex
CREATE UNIQUE INDEX "GameVersion_gameId_version_key" ON "GameVersion"("gameId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "Game_currentVersionId_key" ON "Game"("currentVersionId");

-- AddForeignKey
ALTER TABLE "Game" ADD CONSTRAINT "Game_currentVersionId_fkey" FOREIGN KEY ("currentVersionId") REFERENCES "GameVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GameVersion" ADD CONSTRAINT "GameVersion_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game"("id") ON DELETE CASCADE ON UPDATE CASCADE;
