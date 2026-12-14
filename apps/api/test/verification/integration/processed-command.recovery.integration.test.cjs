const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const { withPrisma } = require("../support/prisma.cjs");
const {
  ProcessedCommandService,
} = require("../../../test-dist/src/games/engine/processed-command.service.js");

test("recovers an expired processing lease and completes the command", async () => {
  await withPrisma(async (prisma) => {
    const commandId = `verification-recovery-${randomUUID()}`;
    const request = {
      commandId,
      commandType: "VERIFICATION_RECOVERY",
      matchId: null,
      payloadHash: "verification-recovery-v1",
    };

    await prisma.processedCommand.create({
      data: {
        ...request,
        status: "PROCESSING",
        claimToken: randomUUID(),
        lockExpiresAt: new Date(Date.now() - 60_000),
      },
    });

    const service = new ProcessedCommandService(prisma);
    let executions = 0;

    try {
      const result = await service.execute(request, async () => {
        executions += 1;
        return { recovered: true };
      });

      assert.equal(result.status, "COMPLETED");
      assert.equal(result.duplicate, false);
      assert.deepEqual(result.result, { recovered: true });
      assert.equal(executions, 1);

      const stored = await prisma.processedCommand.findUnique({
        where: { commandId },
      });

      assert.ok(stored);
      assert.equal(stored.status, "COMPLETED");
      assert.equal(stored.claimToken, null);
      assert.equal(stored.lockExpiresAt, null);
    } finally {
      await prisma.processedCommand.deleteMany({
        where: { commandId },
      });
    }
  });
});
