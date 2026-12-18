import assert = require("node:assert/strict");
import { test } from "node:test";

import { OwnershipService } from "../../../src/ownership/services/ownership.service";
import { HttpException } from "@nestjs/common";
function expectHttpStatus(status: number) {
  return (error: any) => {
    assert.ok(error instanceof HttpException);
    assert.equal(error.getStatus(), status);
    return true;
  };
}
const BASE_TIME = new Date("2026-12-17T12:00:00.000Z");

function createHarness() {
  const attempts: any[] = [];
  const calls = {
    passwordChecks: 0,
    transactionCount: 0,
  };

  let clockTick = 0;
  let clockOffset = 0;
  let nextId = 0;
  let passwordResult = false;

  const getNow = () =>
    new Date(BASE_TIME.getTime() + clockOffset + ++clockTick);

  const tx = {
    $queryRaw: async (query: TemplateStringsArray) => {
      if (query.join("").includes("FOR UPDATE")) {
        return [{ id: "platform" }];
      }
      return [{ now: getNow() }];
    },

    platformOwnership: {
      findUnique: async () => ({
        primaryOwner: {
          userId: "primary-user",
          type: "PRIMARY_OWNER",
          status: "ACTIVE",
        },
      }),
    },

    ownershipVerificationAttempt: {
      findFirst: async (args: any) => {
        const statuses = args.where.status.in as string[];

        return attempts
          .filter(
            (item) =>
              item.userId === args.where.userId &&
              item.type === args.where.type &&
              statuses.includes(item.status),
          )
          .sort((a, b) => {
            const timeDifference =
              b.attemptedAt.getTime() - a.attemptedAt.getTime();

            return timeDifference || b.id.localeCompare(a.id);
          })[0] ?? null;
      },

      count: async (args: any) => {
        return attempts.filter((item) => {
          if (
            item.userId !== args.where.userId ||
            item.type !== args.where.type ||
            item.status !== "FAILED"
          ) {
            return false;
          }

          const boundary = args.where.attemptedAt?.gt;
          return !boundary || item.attemptedAt > boundary;
        }).length;
      },

      create: async (args: any) => {
        const record = {
          id: `attempt-${String(++nextId).padStart(5, "0")}`,
          ...args.data,
          attemptedAt: args.data.attemptedAt ?? getNow(),
        };

        attempts.push(record);
        return record;
      },
    },
  };

  const prisma = {
    $transaction: async (callback: (client: any) => Promise<unknown>) => {
      calls.transactionCount++;
      return callback(tx);
    },
  };

  const authService = {
    verifyUserPassword: async () => {
      calls.passwordChecks++;
      return passwordResult;
    },
  };

  return {
    service: new OwnershipService(prisma as any, authService as any),
    attempts,
    calls,
    setPasswordResult: (value: boolean) => {
      passwordResult = value;
    },
    advanceClock: (milliseconds: number) => {
      clockOffset += milliseconds;
    },
  };
}

async function expectStatus(
  promise: Promise<void>,
  status: number,
) {
  await assert.rejects(promise, (error: any) => {
    assert.ok(error instanceof HttpException);
    assert.equal(error.getStatus(), status);
    return true;
  });
}

test("records a successful password verification", async () => {
  const h = createHarness();
  h.setPasswordResult(true);

  await h.service.verifyPrimaryOwnerPassword(
    "primary-user",
    "correct-password",
    "APPOINT_OWNER",
  );

  assert.equal(h.attempts.length, 1);
  assert.equal(h.attempts[0].status, "SUCCEEDED");
  assert.equal(h.attempts[0].context.operation, "APPOINT_OWNER");
  assert.ok(h.attempts[0].attemptedAt instanceof Date);
});

test("allows the first four failed attempts", async () => {
  const h = createHarness();

  for (let index = 0; index < 4; index++) {
    await assert.rejects(
      h.service.verifyPrimaryOwnerPassword(
        "primary-user",
        "wrong-password",
        "APPOINT_OWNER",
      ),
      expectHttpStatus(401),
    );
  }

  assert.equal(
    h.attempts.filter((item) => item.status === "FAILED").length,
    4,
  );
  assert.equal(h.attempts.some((item) => item.status === "LOCKED"), false);
});

test("locks after the fifth consecutive failed attempt", async () => {
  const h = createHarness();

  for (let index = 0; index < 4; index++) {
    await assert.rejects(
      h.service.verifyPrimaryOwnerPassword(
        "primary-user",
        "wrong-password",
        "APPOINT_OWNER",
      ),
      expectHttpStatus(401),
    );
  }

  await expectStatus(
    h.service.verifyPrimaryOwnerPassword(
      "primary-user",
      "wrong-password",
      "REMOVE_OWNER",
    ),
    429,
  );

  assert.equal(
    h.attempts.filter((item) => item.status === "FAILED").length,
    5,
  );

  const lockRecord = h.attempts.find((item) => item.status === "LOCKED");
  assert.ok(lockRecord);
  assert.equal(lockRecord.context.trigger, "FIVE_FAILED_ATTEMPTS");
  assert.equal(
    new Date(lockRecord.context.lockUntil).getTime() -
      lockRecord.attemptedAt.getTime(),
    30 * 60 * 1000,
  );
});

test("records attempts during lock without checking the password or extending the lock", async () => {
  const h = createHarness();
  const originalLockUntil = new Date(
    BASE_TIME.getTime() + 30 * 60 * 1000,
  );

  h.attempts.push({
    id: "existing-lock",
    userId: "primary-user",
    type: "PASSWORD_REAUTH",
    status: "LOCKED",
    attemptedAt: BASE_TIME,
    context: {
      lockUntil: originalLockUntil.toISOString(),
    },
  });

  await expectStatus(
    h.service.verifyPrimaryOwnerPassword(
      "primary-user",
      "correct-password",
      "RESTORE_OWNER",
      "203.0.113.30",
      "GamingHub-Test/3.0",
    ),
    429,
  );

  assert.equal(h.calls.passwordChecks, 0);
  assert.equal(h.attempts.length, 2);

  const blockedAttempt = h.attempts[1];
  assert.equal(blockedAttempt.status, "LOCKED");
  assert.equal(blockedAttempt.context.operation, "RESTORE_OWNER");
  assert.equal(blockedAttempt.context.trigger, "ACTIVE_LOCK");
  assert.equal(blockedAttempt.context.lockUntil, originalLockUntil.toISOString());
  assert.equal(blockedAttempt.ipAddress, "203.0.113.30");
  assert.equal(blockedAttempt.userAgent, "GamingHub-Test/3.0");
});

test("allows a new attempt after the 30-minute lock expires", async () => {
  const h = createHarness();

  h.attempts.push({
    id: "expired-lock",
    userId: "primary-user",
    type: "PASSWORD_REAUTH",
    status: "LOCKED",
    attemptedAt: BASE_TIME,
    context: {
      lockUntil: new Date(BASE_TIME.getTime() + 30 * 60 * 1000).toISOString(),
    },
  });

  h.advanceClock(31 * 60 * 1000);

  await assert.rejects(
    h.service.verifyPrimaryOwnerPassword(
      "primary-user",
      "wrong-password",
      "ASSIGN_BACKUP_OWNER",
    ),
    expectHttpStatus(401),
  );

  assert.equal(h.calls.passwordChecks, 1);
  assert.equal(h.attempts.filter((item) => item.status === "FAILED").length, 1);
});

test("a successful verification resets the consecutive failure counter", async () => {
  const h = createHarness();

  for (let index = 0; index < 4; index++) {
    await assert.rejects(
      h.service.verifyPrimaryOwnerPassword(
        "primary-user",
        "wrong-password",
        "APPOINT_OWNER",
      ),
      expectHttpStatus(401),
    );
  }

  h.setPasswordResult(true);

  await h.service.verifyPrimaryOwnerPassword(
    "primary-user",
    "correct-password",
    "APPOINT_OWNER",
  );

  h.setPasswordResult(false);

  for (let index = 0; index < 4; index++) {
    await assert.rejects(
      h.service.verifyPrimaryOwnerPassword(
        "primary-user",
        "wrong-password",
        "REMOVE_OWNER",
      ),
      expectHttpStatus(401),
    );
  }

  assert.equal(h.attempts.some((item) => item.status === "LOCKED"), false);

  await expectStatus(
    h.service.verifyPrimaryOwnerPassword(
      "primary-user",
      "wrong-password",
      "SUSPEND_OWNER",
    ),
    429,
  );
});

test("shares the failure counter across sensitive operations", async () => {
  const h = createHarness();
  const operations = [
    "APPOINT_OWNER",
    "REMOVE_OWNER",
    "SUSPEND_OWNER",
    "RESTORE_OWNER",
    "ASSIGN_BACKUP_OWNER",
  ];

  for (const operation of operations.slice(0, 4)) {
    await assert.rejects(
      h.service.verifyPrimaryOwnerPassword(
        "primary-user",
        "wrong-password",
        operation,
      ),
      expectHttpStatus(401),
    );
  }

  await expectStatus(
    h.service.verifyPrimaryOwnerPassword(
      "primary-user",
      "wrong-password",
      operations[4],
    ),
    429,
  );

  assert.equal(h.attempts.filter((item) => item.status === "LOCKED").length, 1);
});

test("fails closed when a lock record has invalid lockUntil data", async () => {
  const h = createHarness();

  h.attempts.push({
    id: "malformed-lock",
    userId: "primary-user",
    type: "PASSWORD_REAUTH",
    status: "LOCKED",
    attemptedAt: BASE_TIME,
    context: {},
  });

  await expectStatus(
    h.service.verifyPrimaryOwnerPassword(
      "primary-user",
      "correct-password",
      "CANCEL_OWNERSHIP_TRANSFER",
    ),
    429,
  );

  assert.equal(h.calls.passwordChecks, 0);
});

test("rejects users who are not the active primary owner", async () => {
  const h = createHarness();

  await assert.rejects(
    h.service.verifyPrimaryOwnerPassword(
      "another-user",
      "any-password",
      "APPOINT_OWNER",
    ),
  );

  assert.equal(h.calls.passwordChecks, 0);
  assert.equal(h.attempts.length, 0);
});

test("records IP address and user agent for successful verification", async () => {
  const h = createHarness();
  h.setPasswordResult(true);

  await h.service.verifyPrimaryOwnerPassword(
    "primary-user",
    "correct-password",
    "APPOINT_OWNER",
    "203.0.113.10",
    "GamingHub-Test/1.0",
  );

  assert.equal(h.attempts[0].ipAddress, "203.0.113.10");
  assert.equal(h.attempts[0].userAgent, "GamingHub-Test/1.0");
  assert.equal(h.attempts[0].context.operation, "APPOINT_OWNER");
});

test("records IP address and user agent for failed verification", async () => {
  const h = createHarness();

  await assert.rejects(
    h.service.verifyPrimaryOwnerPassword(
      "primary-user",
      "wrong-password",
      "REMOVE_OWNER",
      "203.0.113.20",
      "GamingHub-Test/2.0",
    ),
    expectHttpStatus(401),
  );

  assert.equal(h.attempts[0].status, "FAILED");
  assert.equal(h.attempts[0].ipAddress, "203.0.113.20");
  assert.equal(h.attempts[0].userAgent, "GamingHub-Test/2.0");
  assert.equal(h.attempts[0].context.operation, "REMOVE_OWNER");
});
