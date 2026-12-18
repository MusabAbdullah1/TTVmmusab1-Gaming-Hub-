const test = require("node:test");
const assert = require("node:assert/strict");
const { OwnershipSchedulerService } = require("../../../test-dist/src/ownership/services/ownership-scheduler.service.js");
const { withOwnershipDatabase } = require("../support/ownership-prisma.cjs");

async function createScenario(prisma, options = {}) {
  const primaryUser = await prisma.user.create({
    data: { displayName: "Primary Owner Test" },
  });

  const targetUser = await prisma.user.create({
    data: { displayName: "Target Owner Test" },
  });

  const primary = await prisma.platformOwner.create({
    data: {
      userId: primaryUser.id,
      type: "PRIMARY_OWNER",
      status: options.primaryStatus || "ACTIVE",
    },
  });

  const target = await prisma.platformOwner.create({
    data: {
      userId: targetUser.id,
      type: "OWNER",
      status: options.targetStatus || "ACTIVE",
    },
  });

  const requestedAt =
    options.requestedAt ||
    new Date(Date.now() - 24 * 60 * 60 * 1000 - 60_000);
  const scheduledAt =
    options.scheduledAt ||
    new Date(requestedAt.getTime() + 24 * 60 * 60 * 1000);

  const transfer = await prisma.$transaction(async (tx) => {
    await tx.platformOwnership.create({
      data: {
        id: "platform",
        primaryOwnerId: primary.id,
      },
    });

    const createdTransfer = await tx.ownershipTransfer.create({
      data: {
        type: "VOLUNTARY",
        status: "PENDING",
        fromOwnerId: primary.id,
        toOwnerId: target.id,
        reason: "Integration test ownership transfer",
        actorUserId: primaryUser.id,
        requestedAt,
        scheduledAt,
      },
    });

    await tx.platformOwnership.update({
      where: { id: "platform" },
      data: {
        activeProcessType: "VOLUNTARY_TRANSFER",
        activeProcessId: createdTransfer.id,
      },
    });

    return createdTransfer;
  });

  return { primaryUser, targetUser, primary, target, transfer };
}

test("ownership scheduler integration", async (t) => {
  await t.test("completes a due transfer and records history and audit", async () => {
    await withOwnershipDatabase(async (prisma) => {
      const data = await createScenario(prisma);
      const scheduler = new OwnershipSchedulerService(prisma);

      await scheduler.processVoluntaryTransfer();

      const [transfer, ownership, primary, target, history, audit] =
        await Promise.all([
          prisma.ownershipTransfer.findUnique({ where: { id: data.transfer.id } }),
          prisma.platformOwnership.findUnique({ where: { id: "platform" } }),
          prisma.platformOwner.findUnique({ where: { id: data.primary.id } }),
          prisma.platformOwner.findUnique({ where: { id: data.target.id } }),
          prisma.ownershipHistory.findMany({ where: { ownerId: { in: [data.primary.id, data.target.id] } } }),
          prisma.auditLog.findMany({
            where: {
              action: "OWNERSHIP_TRANSFER_COMPLETED",
              entityId: data.transfer.id,
            },
          }),
        ]);

      assert.equal(transfer.status, "COMPLETED");
      assert.ok(transfer.completedAt);
      assert.equal(ownership.primaryOwnerId, data.target.id);
      assert.equal(ownership.activeProcessType, "NONE");
      assert.equal(ownership.activeProcessId, null);
      assert.equal(primary.type, "OWNER");
      assert.equal(target.type, "PRIMARY_OWNER");
      assert.equal(history.length, 2);
      assert.equal(audit.length, 1);
    });
  });

  await t.test("does not complete a transfer before its scheduled time", async () => {
    await withOwnershipDatabase(async (prisma) => {
      const requestedAt = new Date(Date.now() - 23 * 60 * 60 * 1000);
      const data = await createScenario(prisma, {
        requestedAt,
        scheduledAt: new Date(requestedAt.getTime() + 24 * 60 * 60 * 1000),
      });

      const scheduler = new OwnershipSchedulerService(prisma);
      await scheduler.processVoluntaryTransfer();

      const transfer = await prisma.ownershipTransfer.findUnique({
        where: { id: data.transfer.id },
      });
      const ownership = await prisma.platformOwnership.findUnique({
        where: { id: "platform" },
      });

      assert.equal(transfer.status, "PENDING");
      assert.equal(ownership.primaryOwnerId, data.primary.id);
      assert.equal(ownership.activeProcessType, "VOLUNTARY_TRANSFER");
    });
  });

  await t.test("cancels the transfer when the target is no longer eligible", async () => {
    await withOwnershipDatabase(async (prisma) => {
      const data = await createScenario(prisma, {
        targetStatus: "SUSPENDED",
      });

      const scheduler = new OwnershipSchedulerService(prisma);
      await scheduler.processVoluntaryTransfer();

      const [transfer, ownership, primary, target, audit] = await Promise.all([
        prisma.ownershipTransfer.findUnique({ where: { id: data.transfer.id } }),
        prisma.platformOwnership.findUnique({ where: { id: "platform" } }),
        prisma.platformOwner.findUnique({ where: { id: data.primary.id } }),
        prisma.platformOwner.findUnique({ where: { id: data.target.id } }),
        prisma.auditLog.findMany({
          where: {
            action: "OWNERSHIP_TRANSFER_AUTO_CANCELLED",
            entityId: data.transfer.id,
          },
        }),
      ]);

      assert.equal(transfer.status, "CANCELLED");
      assert.equal(transfer.cancellationReason, "Target owner is no longer eligible");
      assert.equal(ownership.primaryOwnerId, data.primary.id);
      assert.equal(ownership.activeProcessType, "NONE");
      assert.equal(ownership.activeProcessId, null);
      assert.equal(primary.type, "PRIMARY_OWNER");
      assert.equal(target.type, "OWNER");
      assert.equal(audit.length, 1);
    });
  });

  await t.test("a new scheduler instance resumes the persisted pending transfer", async () => {
    await withOwnershipDatabase(async (prisma) => {
      const data = await createScenario(prisma);

      const previousInstance = new OwnershipSchedulerService(prisma);
      assert.ok(previousInstance);

      const restartedInstance = new OwnershipSchedulerService(prisma);
      await restartedInstance.processVoluntaryTransfer();

      const transfer = await prisma.ownershipTransfer.findUnique({
        where: { id: data.transfer.id },
      });
      const ownership = await prisma.platformOwnership.findUnique({
        where: { id: "platform" },
      });

      assert.equal(transfer.status, "COMPLETED");
      assert.equal(ownership.primaryOwnerId, data.target.id);
    });
  });

  await t.test("rolls back all changes after a history failure and succeeds on retry", async () => {
    await withOwnershipDatabase(async (prisma) => {
      const data = await createScenario(prisma);

      await prisma.$executeRawUnsafe(`
        CREATE OR REPLACE FUNCTION ownership_test_fail_history()
        RETURNS trigger
        LANGUAGE plpgsql
        AS $$
        BEGIN
          RAISE EXCEPTION 'Forced ownership history failure';
        END;
        $$
      `);

      await prisma.$executeRawUnsafe(`
        CREATE TRIGGER ownership_test_fail_history_trigger
        BEFORE INSERT ON "OwnershipHistory"
        FOR EACH ROW
        EXECUTE FUNCTION ownership_test_fail_history()
      `);

      const scheduler = new OwnershipSchedulerService(prisma);
      await scheduler.processVoluntaryTransfer();

      const [failedTransfer, failedOwnership, failedPrimary, failedTarget, failedHistory, failedAudit] =
        await Promise.all([
          prisma.ownershipTransfer.findUnique({ where: { id: data.transfer.id } }),
          prisma.platformOwnership.findUnique({ where: { id: "platform" } }),
          prisma.platformOwner.findUnique({ where: { id: data.primary.id } }),
          prisma.platformOwner.findUnique({ where: { id: data.target.id } }),
          prisma.ownershipHistory.count(),
          prisma.auditLog.count({
            where: {
              action: "OWNERSHIP_TRANSFER_COMPLETED",
              entityId: data.transfer.id,
            },
          }),
        ]);

      assert.equal(failedTransfer.status, "PENDING");
      assert.equal(failedTransfer.completedAt, null);
      assert.equal(failedOwnership.primaryOwnerId, data.primary.id);
      assert.equal(failedOwnership.activeProcessType, "VOLUNTARY_TRANSFER");
      assert.equal(failedPrimary.type, "PRIMARY_OWNER");
      assert.equal(failedTarget.type, "OWNER");
      assert.equal(failedHistory, 0);
      assert.equal(failedAudit, 0);

      await prisma.$executeRawUnsafe(`
        DROP TRIGGER ownership_test_fail_history_trigger ON "OwnershipHistory"
      `);
      await prisma.$executeRawUnsafe(`
        DROP FUNCTION ownership_test_fail_history()
      `);

      await scheduler.processVoluntaryTransfer();

      const [retriedTransfer, retriedOwnership, retriedHistory, retriedAudit] =
        await Promise.all([
          prisma.ownershipTransfer.findUnique({ where: { id: data.transfer.id } }),
          prisma.platformOwnership.findUnique({ where: { id: "platform" } }),
          prisma.ownershipHistory.count(),
          prisma.auditLog.count({
            where: {
              action: "OWNERSHIP_TRANSFER_COMPLETED",
              entityId: data.transfer.id,
            },
          }),
        ]);

      assert.equal(retriedTransfer.status, "COMPLETED");
      assert.equal(retriedOwnership.primaryOwnerId, data.target.id);
      assert.equal(retriedHistory, 2);
      assert.equal(retriedAudit, 1);
    });
  });
});
