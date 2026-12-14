const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const { withPrisma } = require("../support/prisma.cjs");
const {
  ProcessedCommandService,
} = require("../../../test-dist/src/games/engine/processed-command.service.js");

test("rejects reuse of a command ID with a different payload hash", async () => {
  await withPrisma(async (prisma) => {
    const commandId = `verification-hash-${randomUUID()}`;
    const request = {
      commandId,
      commandType: "VERIFICATION_HASH",
      matchId: null,
      payloadHash: "verification-payload-original",
    };

    const service = new ProcessedCommandService(prisma);
    let executions = 0;

    try {
      const first = await service.execute(request, async () => {
        executions += 1;
        return { original: true };
      });

      assert.equal(first.status, "COMPLETED");
      assert.equal(executions, 1);

      await assert.rejects(
        service.execute(
          {
            ...request,
            payloadHash: "verification-payload-modified",
          },
          async () => {
            executions += 1;
            return { modified: true };
          },
        ),
      );

      assert.equal(executions, 1);

      const stored = await prisma.processedCommand.findUnique({
        where: { commandId },
      });

      assert.ok(stored);
      assert.equal(stored.status, "COMPLETED");
      assert.equal(stored.payloadHash, "verification-payload-original");
      assert.deepEqual(stored.result, { original: true });
    } finally {
      await prisma.processedCommand.deleteMany({
        where: { commandId },
      });
    }
  });
});
