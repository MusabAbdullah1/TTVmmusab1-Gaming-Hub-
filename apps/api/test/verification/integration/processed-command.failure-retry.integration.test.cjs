const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const { withPrisma } = require("../support/prisma.cjs");
const {
  ProcessedCommandService,
} = require("../../../test-dist/src/games/engine/processed-command.service.js");

test("keeps a failed command terminal and does not execute it again on retry", async () => {
  await withPrisma(async (prisma) => {
    const commandId = `verification-failure-${randomUUID()}`;
    const request = {
      commandId,
      commandType: "VERIFICATION_FAILURE",
      matchId: null,
      payloadHash: "verification-failure-v1",
    };

    const service = new ProcessedCommandService(prisma);
    let retryExecutions = 0;

    try {
      await assert.rejects(
        service.execute(request, async () => {
          throw new Error("verification failure");
        }),
      );

      const failed = await prisma.processedCommand.findUnique({
        where: { commandId },
      });

      assert.ok(failed);
      assert.equal(failed.status, "FAILED");
      assert.equal(failed.claimToken, null);
      assert.equal(failed.lockExpiresAt, null);

      const retry = await service.execute(request, async () => {
        retryExecutions += 1;
        return { retried: true };
      });

      assert.equal(retry.status, "FAILED");
      assert.equal(retryExecutions, 0);

      const stored = await prisma.processedCommand.findUnique({
        where: { commandId },
      });

      assert.ok(stored);
      assert.equal(stored.status, "FAILED");
      assert.equal(stored.claimToken, null);
      assert.equal(stored.lockExpiresAt, null);
    } finally {
      await prisma.processedCommand.deleteMany({
        where: { commandId },
      });
    }
  });
});
