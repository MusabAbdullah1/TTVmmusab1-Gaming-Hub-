const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const { withPrisma } = require("../support/prisma.cjs");
const {
  ProcessedCommandService,
} = require("../../../test-dist/src/games/engine/processed-command.service.js");

test("recovers a processing command with a missing lease expiration", async () => {
  await withPrisma(async (prisma) => {
    const commandId = `verification-null-lease-${randomUUID()}`;
    const request = {
      commandId,
      commandType: "VERIFICATION_NULL_LEASE",
      matchId: null,
      payloadHash: "verification-null-lease-v1",
    };

    await prisma.processedCommand.create({
      data: {
        ...request,
        status: "PROCESSING",
        claimToken: randomUUID(),
        lockExpiresAt: null,
      },
    });

    const service = new ProcessedCommandService(prisma);
    let executions = 0;

    try {
      const result = await service.execute(request, async () => {
        executions += 1;
        return { recovered: true, lease: "missing" };
      });

      assert.equal(result.status, "COMPLETED");
      assert.equal(result.duplicate, false);
      assert.deepEqual(result.result, {
        recovered: true,
        lease: "missing",
      });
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
