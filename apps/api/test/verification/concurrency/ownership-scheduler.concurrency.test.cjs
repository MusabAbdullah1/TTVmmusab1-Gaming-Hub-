const test = require("node:test");
const assert = require("node:assert/strict");

const {
  OwnershipSchedulerService,
} = require("../../../test-dist/src/ownership/services/ownership-scheduler.service.js");
const {
  withOwnershipDatabase,
} = require("../support/ownership-prisma.cjs");

async function createDueTransfer(prisma) {
  const primaryUser = await prisma.user.create({
    data: { displayName: "Concurrent Primary Owner Test" },
  });

  const targetUser = await prisma.user.create({
    data: { displayName: "Concurrent Target Owner Test" },
  });

  const primary = await prisma.platformOwner.create({
    data: {
      userId: primaryUser.id,
      type: "PRIMARY_OWNER",
      status: "ACTIVE",
    },
  });

  const target = await prisma.platformOwner.create({
    data: {
      userId: targetUser.id,
      type: "OWNER",
      status: "ACTIVE",
    },
  });

  const requestedAt = new Date(Date.now() - 24 * 60 * 60 * 1000 - 60_000);
  const scheduledAt = new Date(requestedAt.getTime() + 24 * 60 * 60 * 1000);

  const transfer = await prisma.$transaction(async (tx) => {
    await tx.platformOwnership.create({
      data: {
        id: "platform",
        primaryOwnerId: primary.id,
      },
    });

    const created = await tx.ownershipTransfer.create({
      data: {
        type: "VOLUNTARY",
        status: "PENDING",
        fromOwnerId: primary.id,
        toOwnerId: target.id,
        reason: "Concurrent scheduler integration test",
        actorUserId: primaryUser.id,
        requestedAt,
        scheduledAt,
      },
    });

    await tx.platformOwnership.update({
      where: { id: "platform" },
      data: {
        activeProcessType: "VOLUNTARY_TRANSFER",
        activeProcessId: created.id,
      },
    });

    return created;
  });

  return { primary, target, transfer };
}

test("concurrent scheduler instances complete a transfer exactly once", async () => {
  await withOwnershipDatabase(async (prisma) => {
    const data = await createDueTransfer(prisma);

    const firstScheduler = new OwnershipSchedulerService(prisma);
    const secondScheduler = new OwnershipSchedulerService(prisma);

    await Promise.all([
      firstScheduler.processVoluntaryTransfer(),
      secondScheduler.processVoluntaryTransfer(),
    ]);

    await firstScheduler.processVoluntaryTransfer();
    await secondScheduler.processVoluntaryTransfer();

    const [transfer, ownership, primary, target, history, audit] =
      await Promise.all([
        prisma.ownershipTransfer.findUnique({
          where: { id: data.transfer.id },
        }),
        prisma.platformOwnership.findUnique({
          where: { id: "platform" },
        }),
        prisma.platformOwner.findUnique({
          where: { id: data.primary.id },
        }),
        prisma.platformOwner.findUnique({
          where: { id: data.target.id },
        }),
        prisma.ownershipHistory.findMany({
          where: {
            ownerId: { in: [data.primary.id, data.target.id] },
          },
        }),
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
