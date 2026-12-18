import assert = require("node:assert/strict");
import { test } from "node:test";
import { HttpException } from "@nestjs/common";
import { OwnershipService } from "../../../src/ownership/services/ownership.service";

const NOW = new Date("2026-12-18T03:00:00.000Z");

function createHarness(options: {
  activeProcessType?: string;
  activeProcessId?: string | null;
  targetType?: string;
  targetStatus?: string;
  targetUserId?: string;
  updateCount?: number;
} = {}) {
  const scheduledAt = new Date(NOW.getTime() + 24 * 60 * 60 * 1000);
  const transfer = {
    id: "transfer-1",
    type: "VOLUNTARY",
    status: "PENDING",
    fromOwnerId: "primary-membership",
    toOwnerId: "target-membership",
    reason: "Planned ownership succession",
    requestedAt: NOW,
    scheduledAt,
    actorUserId: "primary-user",
  };

  const state = {
    activeProcessType: options.activeProcessType ?? "NONE",
    activeProcessId: options.activeProcessId ?? null,
    transferStatus: "PENDING",
    lockUpdates: [] as any[],
    transferCreate: null as any,
    transferUpdateWhere: null as any,
    auditRecords: [] as any[],
    ownershipUpdateCount: 0,
  };

  const ownership = {
    primaryOwner: {
      id: "primary-membership",
      userId: "primary-user",
      type: "PRIMARY_OWNER",
      status: "ACTIVE",
    },
    activeProcessType: state.activeProcessType,
    activeProcessId: state.activeProcessId,
  };

  const target = {
    id: "target-membership",
    userId: options.targetUserId ?? "target-user",
    type: options.targetType ?? "OWNER",
    status: options.targetStatus ?? "ACTIVE",
    user: {
      id: options.targetUserId ?? "target-user",
      displayName: "Target Owner",
      username: "target",
    },
  };

  const tx = {
    $queryRaw: async (query: TemplateStringsArray) => {
      if (query.join("").includes("FOR UPDATE")) {
        return [{ id: "platform" }];
      }
      return [{ now: NOW }];
    },
    platformOwnership: {
      findUnique: async () => ownership,
      update: async (args: any) => {
        state.ownershipUpdateCount++;
        state.lockUpdates.push(args.data);
        Object.assign(ownership, args.data);
        return ownership;
      },
    },
    platformOwner: {
      findUnique: async () => target,
    },
    ownershipTransfer: {
      create: async (args: any) => {
        state.transferCreate = args.data;
        return { ...transfer, ...args.data };
      },
      findUnique: async () => ({
        id: transfer.id,
        type: transfer.type,
        status: state.transferStatus,
        fromOwnerId: transfer.fromOwnerId,
        toOwnerId: transfer.toOwnerId,
        scheduledAt: transfer.scheduledAt,
      }),
      updateMany: async (args: any) => {
        state.transferUpdateWhere = args.where;
        if ((options.updateCount ?? 1) === 1) {
          state.transferStatus = "CANCELLED";
        }
        return { count: options.updateCount ?? 1 };
      },
    },
    auditLog: {
      create: async (args: any) => {
        state.auditRecords.push(args.data);
        return args.data;
      },
    },
  };

  const prisma = {
    $transaction: async (callback: (client: any) => Promise<unknown>) =>
      callback(tx),
  };

  const authService = {};
  const service = new OwnershipService(prisma as any, authService as any);

  service.verifyPrimaryOwnerPassword = async () => {};

  return { service, state, ownership, transfer, target, scheduledAt };
}

const requestInput = {
  targetOwnerId: "target-membership",
  password: "valid-password",
  reason: "Planned ownership succession",
};

const cancelInput = {
  password: "valid-password",
  reason: "Primary owner changed the succession plan",
};

async function expectStatus(promise: Promise<unknown>, status: number) {
  await assert.rejects(promise, (error: any) => {
    assert.ok(error instanceof HttpException);
    assert.equal(error.getStatus(), status);
    return true;
  });
}

test("creates a voluntary transfer with a 24-hour waiting period", async () => {
  const h = createHarness();

  const result: any = await h.service.requestOwnershipTransfer(
    "primary-user",
    requestInput as any,
    "203.0.113.10",
    "GamingHub-Test/1.0",
  );

  assert.equal(h.state.transferCreate.type, "VOLUNTARY");
  assert.equal(h.state.transferCreate.status, "PENDING");
  assert.equal(h.state.transferCreate.fromOwnerId, "primary-membership");
  assert.equal(h.state.transferCreate.toOwnerId, "target-membership");
  assert.equal(
    h.state.transferCreate.scheduledAt.getTime() -
      h.state.transferCreate.requestedAt.getTime(),
    24 * 60 * 60 * 1000,
  );
  assert.equal(h.ownership.activeProcessType, "VOLUNTARY_TRANSFER");
  assert.equal(h.ownership.activeProcessId, "transfer-1");
  assert.equal(result.target.id, "target-user");
  assert.equal(h.state.auditRecords[0].action, "OWNERSHIP_TRANSFER_REQUESTED");
  assert.equal(h.state.auditRecords[0].ipAddress, "203.0.113.10");
});

test("rejects an ineligible transfer target", async () => {
  const h = createHarness({ targetStatus: "SUSPENDED" });

  await expectStatus(
    h.service.requestOwnershipTransfer("primary-user", requestInput as any),
    409,
  );

  assert.equal(h.state.transferCreate, null);
  assert.equal(h.state.ownershipUpdateCount, 0);
});

test("rejects a transfer while another ownership process is active", async () => {
  const h = createHarness({
    activeProcessType: "EMERGENCY",
    activeProcessId: "emergency-1",
  });

  await expectStatus(
    h.service.requestOwnershipTransfer("primary-user", requestInput as any),
    409,
  );

  assert.equal(h.state.transferCreate, null);
});

test("cancels a pending transfer and releases the ownership lock", async () => {
  const h = createHarness({
    activeProcessType: "VOLUNTARY_TRANSFER",
    activeProcessId: "transfer-1",
  });

  const result: any = await h.service.cancelOwnershipTransfer(
    "primary-user",
    cancelInput as any,
    "203.0.113.20",
    "GamingHub-Test/2.0",
  );

  assert.equal(result.id, "transfer-1");
  assert.equal(result.status, "CANCELLED");
  assert.equal(h.state.transferStatus, "CANCELLED");
  assert.equal(h.state.transferUpdateWhere.toOwnerId, "target-membership");
  assert.equal(
    h.state.transferUpdateWhere.scheduledAt.getTime(),
    h.scheduledAt.getTime(),
  );
  assert.equal(h.ownership.activeProcessType, "NONE");
  assert.equal(h.ownership.activeProcessId, null);
  assert.equal(h.state.auditRecords[0].action, "OWNERSHIP_TRANSFER_CANCELLED");
  assert.equal(h.state.auditRecords[0].ipAddress, "203.0.113.20");
});

test("rejects cancellation when no voluntary transfer is active", async () => {
  const h = createHarness();

  await expectStatus(
    h.service.cancelOwnershipTransfer("primary-user", cancelInput as any),
    409,
  );

  assert.equal(h.state.ownershipUpdateCount, 0);
});

test("preserves the ownership lock when the conditional transfer update fails", async () => {
  const h = createHarness({
    activeProcessType: "VOLUNTARY_TRANSFER",
    activeProcessId: "transfer-1",
    updateCount: 0,
  });

  await expectStatus(
    h.service.cancelOwnershipTransfer("primary-user", cancelInput as any),
    409,
  );

  assert.equal(h.state.ownershipUpdateCount, 0);
  assert.equal(h.ownership.activeProcessType, "VOLUNTARY_TRANSFER");
  assert.equal(h.ownership.activeProcessId, "transfer-1");
  assert.equal(h.state.auditRecords.length, 0);
});

test("conditional cancellation matches both target owner and scheduled time", async () => {
  const h = createHarness({
    activeProcessType: "VOLUNTARY_TRANSFER",
    activeProcessId: "transfer-1",
  });

  await h.service.cancelOwnershipTransfer(
    "primary-user",
    cancelInput as any,
  );

  assert.deepEqual(h.state.transferUpdateWhere, {
    id: "transfer-1",
    type: "VOLUNTARY",
    status: "PENDING",
    fromOwnerId: "primary-membership",
    toOwnerId: "target-membership",
    scheduledAt: h.scheduledAt,
  });
});