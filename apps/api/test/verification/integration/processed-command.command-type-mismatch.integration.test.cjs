const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const { withPrisma } = require("../support/prisma.cjs");
const {
  ProcessedCommandService,
} = require("../../../test-dist/src/games/engine/processed-command.service.js");

test("rejects reuse of a command ID with a different command type", async () => {
  await withPrisma(async (prisma) => {
    const commandId = `verification-type-${randomUUID()}`;
    const request = {
      commandId,
      commandType: "VERIFICATION_TYPE_ORIGINAL",
      matchId: null,
      payloadHash: "verification-type-payload-v1",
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
            commandType: "VERIFICATION_TYPE_MODIFIED",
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
      assert.equal(stored.commandType, "VERIFICATION_TYPE_ORIGINAL");
      assert.deepEqual(stored.result, { original: true });
    } finally {
      await prisma.processedCommand.deleteMany({
        where: { commandId },
      });
    }
  });
});
