const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const { withPrisma } = require("../support/prisma.cjs");
const {
  ProcessedCommandService,
} = require("../../../test-dist/src/games/engine/processed-command.service.js");

test("rejects a concurrent duplicate while the original command owns its lease", async () => {
  await withPrisma(async (prisma) => {
    const commandId = `verification-concurrent-${randomUUID()}`;
    const request = {
      commandId,
      commandType: "VERIFICATION_CONCURRENCY",
      matchId: null,
      payloadHash: "verification-concurrent-v1",
    };

    const service = new ProcessedCommandService(prisma);
    let executions = 0;
    let signalStarted;
    let releaseOperation;

    const started = new Promise((resolve) => {
      signalStarted = resolve;
    });
    const blocked = new Promise((resolve) => {
      releaseOperation = resolve;
    });

    const firstExecution = service.execute(request, async () => {
      executions += 1;
      signalStarted();
      await blocked;
      return { owner: "first" };
    });

    try {
      await started;

      await assert.rejects(
        service.execute(request, async () => {
          executions += 1;
          return { owner: "second" };
        }),
        (error) => error?.getStatus?.() === 409,
      );

      assert.equal(executions, 1);

      releaseOperation();
      const first = await firstExecution;

      assert.equal(first.status, "COMPLETED");
      assert.equal(first.duplicate, false);
      assert.deepEqual(first.result, { owner: "first" });
      assert.equal(executions, 1);

      const stored = await prisma.processedCommand.findUnique({
        where: { commandId },
      });

      assert.ok(stored);
      assert.equal(stored.status, "COMPLETED");
    } finally {
      releaseOperation();
      await firstExecution.catch(() => {});
      await prisma.processedCommand.deleteMany({
        where: { commandId },
      });
    }
  });
});
