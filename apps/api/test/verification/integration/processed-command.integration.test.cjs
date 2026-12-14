const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const { withPrisma } = require("../support/prisma.cjs");
const {
  ProcessedCommandService,
} = require("../../../test-dist/src/games/engine/processed-command.service.js");

test("persists a command once and returns its stored result on retry", async () => {
  await withPrisma(async (prisma) => {
    const commandId = `verification-${randomUUID()}`;
    const request = {
      commandId,
      commandType: "VERIFICATION_TEST",
      matchId: null,
      payloadHash: "verification-payload-v1",
    };

    const service = new ProcessedCommandService(prisma);
    let executions = 0;

    try {
      const first = await service.execute(request, async () => {
        executions += 1;
        return { verified: true, value: 42 };
      });

      assert.equal(first.status, "COMPLETED");
      assert.equal(first.duplicate, false);
      assert.deepEqual(first.result, { verified: true, value: 42 });
      assert.equal(executions, 1);

      const retry = await service.execute(request, async () => {
        executions += 1;
        return { verified: false };
      });

      assert.equal(retry.status, "COMPLETED");
      assert.equal(retry.duplicate, true);
      assert.deepEqual(retry.result, { verified: true, value: 42 });
      assert.equal(executions, 1);

      const stored = await prisma.processedCommand.findUnique({
        where: { commandId },
      });

      assert.ok(stored);
      assert.equal(stored.status, "COMPLETED");
      assert.equal(stored.claimToken, null);
      assert.equal(stored.lockExpiresAt, null);
      assert.deepEqual(stored.result, { verified: true, value: 42 });
    } finally {
      await prisma.processedCommand.deleteMany({
        where: { commandId },
      });
    }
  });
});
