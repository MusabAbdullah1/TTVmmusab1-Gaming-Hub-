import assert = require("node:assert/strict");
import { test } from "node:test";
import { OwnershipSchedulerService } from "../../../src/ownership/services/ownership-scheduler.service";

const now = new Date();
const primary = {
  id: "primary-membership",
  userId: "primary-user",
  type: "PRIMARY_OWNER",
  status: "ACTIVE",
};
const target = {
  id: "target-membership",
  userId: "target-user",
  type: "OWNER",
  status: "ACTIVE",
};
const transfer = {
  id: "transfer-1",
  type: "VOLUNTARY",
  status: "PENDING",
  fromOwnerId: primary.id,
  toOwnerId: target.id,
  actorUserId: primary.userId,
  reason: "Approved ownership transfer",
  scheduledAt: new Date(now.getTime() - 60_000),
};

function createHarness(options: {
  activeProcessType?: string;
  activeProcessId?: string | null;
  scheduledAt?: Date | null;
  primary?: typeof primary | null;
  target?: typeof target | null;
  transferStatus?: string;
  transferMissing?: boolean;
  ownershipMissing?: boolean;
  singletonMissing?: boolean;
  clockMissing?: boolean;
  forceUpdateCountZero?: boolean;
  transactionFails?: boolean;
} = {}) {
  const state = {
    activeProcessType: options.activeProcessType ?? "VOLUNTARY_TRANSFER",
    activeProcessId: options.activeProcessId === undefined
      ? "transfer-1"
      : options.activeProcessId,
    transferStatus: options.transferStatus ?? "PENDING",
    primaryType: options.primary?.type ?? primary.type,
    primaryStatus: options.primary?.status ?? primary.status,
    target: options.target === undefined ? { ...target } : options.target,
  };

  const calls = {
    ownerUpdates: [] as unknown[],
    ownershipUpdates: [] as unknown[],
    transferUpdates: [] as unknown[],
    histories: [] as unknown[],
    audits: [] as unknown[],
    errors: [] as unknown[],
  };

  let queryCount = 0;

  const tx = {
    $queryRaw: async () => {
      if (!queryCount++) {
        return options.singletonMissing ? [] : [{ id: "platform" }];
      }
      return options.clockMissing ? [] : [{ now: new Date() }];
    },
    platformOwnership: {
      findUnique: async () => {
        if (options.ownershipMissing) return null;

        return {
          primaryOwnerId: primary.id,
          activeProcessType: state.activeProcessType,
          activeProcessId: state.activeProcessId,
          primaryOwner: options.primary === null
            ? null
            : {
                ...primary,
                type: state.primaryType,
                status: state.primaryStatus,
              },
        };
      },
      update: async (args: any) => {
        calls.ownershipUpdates.push(args);
        if (args.data.activeProcessType === "NONE") {
          state.activeProcessType = "NONE";
          state.activeProcessId = null;
        }
        return {};
      },
    },
    ownershipTransfer: {
      findUnique: async () => {
        if (options.transferMissing) return null;

        return {
          ...transfer,
          status: state.transferStatus,
          scheduledAt: options.scheduledAt === undefined
            ? transfer.scheduledAt
            : options.scheduledAt,
        };
      },
      updateMany: async (args: any) => {
        calls.transferUpdates.push(args);

        if (
          options.forceUpdateCountZero ||
          state.transferStatus !== args.where.status
        ) {
          return { count: 0 };
        }

        state.transferStatus = args.data.status;
        return { count: 1 };
      },
    },
    platformOwner: {
      findUnique: async () => state.target,
      update: async (args: any) => {
        calls.ownerUpdates.push(args);
        return {};
      },
    },
    ownershipHistory: {
      create: async (args: any) => {
        calls.histories.push(args);
        return {};
      },
    },
    auditLog: {
      create: async (args: any) => {
        calls.audits.push(args);
        return {};
      },
    },
  };

  const prisma = {
    $transaction: async (callback: (client: any) => Promise<unknown>) => {
      if (options.transactionFails) {
        throw new Error("Simulated transaction failure");
      }
      return callback(tx);
    },
  };

  const service = new OwnershipSchedulerService(prisma as any);
  (service as any).logger = {
    error: (...args: unknown[]) => calls.errors.push(args),
  };

  return { service, calls, state };
}

test("does nothing when there is no active ownership process", async () => {
  const h = createHarness({ activeProcessType: "NONE" });

  await h.service.processVoluntaryTransfer();

  assert.equal(h.calls.transferUpdates.length, 0);
  assert.equal(h.calls.ownerUpdates.length, 0);
  assert.equal(h.calls.histories.length, 0);
});

test("does not execute a transfer before its scheduled time", async () => {
  const h = createHarness({
    scheduledAt: new Date(Date.now() + 60_000),
  });

  await h.service.processVoluntaryTransfer();

  assert.equal(h.calls.transferUpdates.length, 0);
  assert.equal(h.calls.ownerUpdates.length, 0);
  assert.equal(h.calls.histories.length, 0);
});

test("completes a due transfer and records both ownership changes", async () => {
  const h = createHarness();

  await h.service.processVoluntaryTransfer();

  assert.equal(h.calls.ownerUpdates.length, 2);
  assert.equal(h.calls.ownershipUpdates.length, 1);
  assert.equal(h.calls.transferUpdates.length, 1);
  assert.equal((h.calls.transferUpdates[0] as any).data.status, "COMPLETED");
  assert.equal(h.calls.histories.length, 2);
  assert.equal(h.calls.audits.length, 1);
  assert.equal(h.state.activeProcessType, "NONE");
  assert.equal(h.state.activeProcessId, null);
});

test("cancels the transfer when the target owner is no longer eligible", async () => {
  const h = createHarness({
    target: { ...target, status: "SUSPENDED" },
  });

  await h.service.processVoluntaryTransfer();

  assert.equal(h.calls.transferUpdates.length, 1);
  assert.equal((h.calls.transferUpdates[0] as any).data.status, "CANCELLED");
  assert.equal(h.calls.ownerUpdates.length, 0);
  assert.equal(h.calls.ownershipUpdates.length, 1);
  assert.equal(h.calls.audits.length, 1);
  assert.equal(h.state.activeProcessType, "NONE");
});

test("cancels the transfer when the current primary owner is no longer eligible", async () => {
  const h = createHarness({
    primary: { ...primary, status: "SUSPENDED" },
  });

  await h.service.processVoluntaryTransfer();

  assert.equal(h.calls.transferUpdates.length, 1);
  assert.equal((h.calls.transferUpdates[0] as any).data.status, "CANCELLED");
  assert.equal(h.calls.ownerUpdates.length, 0);
  assert.equal(h.calls.ownershipUpdates.length, 1);
  assert.equal(h.calls.audits.length, 1);
});

test("does not process a transfer that is no longer pending", async () => {
  const h = createHarness({ transferStatus: "COMPLETED" });

  await h.service.processVoluntaryTransfer();

  assert.equal(h.calls.ownerUpdates.length, 0);
  assert.equal(h.calls.transferUpdates.length, 0);
  assert.equal(h.calls.histories.length, 0);
});

test("handles transaction failure without throwing from the scheduler", async () => {
  const h = createHarness({ transactionFails: true });

  await assert.doesNotReject(h.service.processVoluntaryTransfer());

  assert.equal(h.calls.ownerUpdates.length, 0);
  assert.equal(h.calls.transferUpdates.length, 0);
  assert.equal(h.calls.histories.length, 0);
});

test("logs an error and preserves the process when the singleton row is missing", async () => {
  const h = createHarness({ singletonMissing: true });

  await h.service.processVoluntaryTransfer();

  assert.equal(h.calls.errors.length, 1);
  assert.equal(h.calls.ownershipUpdates.length, 0);
});

test("logs an error and preserves the process when ownership cannot be loaded", async () => {
  const h = createHarness({ ownershipMissing: true });

  await h.service.processVoluntaryTransfer();

  assert.equal(h.calls.errors.length, 1);
  assert.equal(h.calls.ownershipUpdates.length, 0);
});

test("logs an error and preserves the process when activeProcessId is missing", async () => {
  const h = createHarness({ activeProcessId: null });

  await h.service.processVoluntaryTransfer();

  assert.equal(h.calls.errors.length, 1);
  assert.equal(h.calls.transferUpdates.length, 0);
  assert.equal(h.calls.ownershipUpdates.length, 0);
});

test("logs an error and preserves the process when the referenced transfer is missing", async () => {
  const h = createHarness({ transferMissing: true });

  await h.service.processVoluntaryTransfer();

  assert.equal(h.calls.errors.length, 1);
  assert.equal(h.calls.transferUpdates.length, 0);
  assert.equal(h.calls.ownershipUpdates.length, 0);
});

test("logs an error and preserves the process when the database clock is unavailable", async () => {
  const h = createHarness({ clockMissing: true });

  await h.service.processVoluntaryTransfer();

  assert.equal(h.calls.errors.length, 1);
  assert.equal(h.calls.transferUpdates.length, 0);
  assert.equal(h.calls.ownershipUpdates.length, 0);
});

test("logs an error and preserves the process when the primary owner relation is missing", async () => {
  const h = createHarness({ primary: null });

  await h.service.processVoluntaryTransfer();

  assert.equal(h.calls.errors.length, 1);
  assert.equal(h.calls.transferUpdates.length, 0);
  assert.equal(h.calls.ownershipUpdates.length, 0);
  assert.equal(h.state.activeProcessType, "VOLUNTARY_TRANSFER");
});

test("preserves the process when cancellation update affects no row", async () => {
  const h = createHarness({
    target: { ...target, status: "SUSPENDED" },
    forceUpdateCountZero: true,
  });

  await h.service.processVoluntaryTransfer();

  assert.equal(h.calls.transferUpdates.length, 1);
  assert.equal(h.calls.errors.length, 1);
  assert.equal(h.calls.ownershipUpdates.length, 0);
  assert.equal(h.state.activeProcessType, "VOLUNTARY_TRANSFER");
  assert.equal(h.state.activeProcessId, "transfer-1");
});

test("preserves the process when completion update affects no row", async () => {
  const h = createHarness({ forceUpdateCountZero: true });

  await h.service.processVoluntaryTransfer();

  assert.equal(h.calls.transferUpdates.length, 1);
  assert.equal(h.calls.ownerUpdates.length, 0);
  assert.equal(h.calls.errors.length, 1);
  assert.equal(h.calls.ownershipUpdates.length, 0);
  assert.equal(h.state.activeProcessType, "VOLUNTARY_TRANSFER");
  assert.equal(h.state.activeProcessId, "transfer-1");
});


