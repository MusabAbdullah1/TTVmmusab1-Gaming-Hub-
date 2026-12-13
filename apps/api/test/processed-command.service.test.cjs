
const { test } = require("node:test");
const assert = require("node:assert/strict");

const { Prisma } = require("@hub/database");
const { ConflictException } = require("@nestjs/common");

const {
  ProcessedCommandService,
} = require("../test-dist/src/games/engine/processed-command.service.js");

const request = {
  commandId: "test-command-001",
  commandType: "MATCH_START",
  matchId: "match-001",
  payloadHash: "hash-001",
};

function createPrismaError() {
  return Object.assign(
    Object.create(Prisma.PrismaClientKnownRequestError.prototype),
    { code: "P2002" },
  );
}

test("executes a new command exactly once", async () => {
  let executions = 0;

  const prisma = {
    processedCommand: {
      create: async () => ({}),
      update: async ({ data }) => data,
    },
    $transaction: async (callback) =>
      callback({
        processedCommand: {
          update: async ({ data }) => data,
        },
      }),
  };

  const service = new ProcessedCommandService(prisma);

  const result = await service.execute(request, async () => {
    executions++;
    return { success: true };
  });

  assert.equal(executions, 1);
  assert.equal(result.duplicate, false);
  assert.equal(result.status, "COMPLETED");
  assert.deepEqual(result.result, { success: true });
});

test("returns the saved result for a duplicate command", async () => {
  let executions = 0;

  const prisma = {
    processedCommand: {
      create: async () => {
        throw createPrismaError();
      },
      findUnique: async () => ({
        ...request,
        status: "COMPLETED",
        result: { success: true },
      }),
    },
  };

  const service = new ProcessedCommandService(prisma);

  const result = await service.execute(request, async () => {
    executions++;
    return { success: true };
  });

  assert.equal(executions, 0);
  assert.equal(result.duplicate, true);
  assert.deepEqual(result.result, { success: true });
});

test("rejects reusing a command ID with a different payload", async () => {
  const prisma = {
    processedCommand: {
      create: async () => {
        throw createPrismaError();
      },
      findUnique: async () => ({
        ...request,
        payloadHash: "different-hash",
        status: "COMPLETED",
      }),
    },
  };

  const service = new ProcessedCommandService(prisma);

  await assert.rejects(
    () => service.execute(request, async () => ({ success: true })),
    (error) => error instanceof ConflictException,
  );
});

test("records a failed command when execution throws", async () => {
  let savedFailure = null;

  const prisma = {
    processedCommand: {
      create: async () => ({}),
      update: async ({ data }) => {
        savedFailure = data;
        return data;
      },
    },
    $transaction: async (callback) =>
      callback({
        processedCommand: {
          update: async ({ data }) => data,
        },
      }),
  };

  const service = new ProcessedCommandService(prisma);

  await assert.rejects(
    () =>
      service.execute(request, async () => {
        throw new Error("Test failure");
      }),
    /Test failure/,
  );

  assert.equal(savedFailure.status, "FAILED");
  assert.equal(savedFailure.errorCode, "EXECUTION_FAILED");
});


test("rejects a duplicate command while the original is processing", async () => {
  let executions = 0;

  const prisma = {
    processedCommand: {
      create: async () => {
        throw createPrismaError();
      },
      findUnique: async () => ({
        ...request,
        status: "PROCESSING",
        result: null,
      }),
    },
  };

  const service = new ProcessedCommandService(prisma);

  await assert.rejects(
    () =>
      service.execute(request, async () => {
        executions++;
        return { success: true };
      }),
    (error) => error instanceof ConflictException,
  );

  assert.equal(executions, 0);
});

test("does not re-execute a previously failed command", async () => {
  let executions = 0;

  const prisma = {
    processedCommand: {
      create: async () => {
        throw createPrismaError();
      },
      findUnique: async () => ({
        ...request,
        status: "FAILED",
        result: null,
        errorCode: "EXECUTION_FAILED",
      }),
    },
  };

  const service = new ProcessedCommandService(prisma);

  const result = await service.execute(request, async () => {
    executions++;
    return { success: true };
  });

  assert.equal(executions, 0);
  assert.equal(result.duplicate, true);
  assert.equal(result.status, "FAILED");
  assert.equal(result.errorCode, "EXECUTION_FAILED");
});


const {
  createCommandPayloadHash,
} = require("../test-dist/src/games/engine/command-hash.service.js");

const hashCommand = (payload, context = {}) =>
  createCommandPayloadHash(
    {
      commandId: "hash-test-001",
      type: "START_MATCH",
      matchId: "match-001",
      payload,
      issuedAt: new Date("2026-12-12T00:00:00.000Z"),
    },
    {
      actorUserId: "user-001",
      actorGuestId: null,
      isSystemCommand: false,
      ...context,
    },
  );

test("generates the same hash regardless of object key order", () => {
  const first = hashCommand({
    settings: { rounds: 5, duration: 60 },
  });

  const second = hashCommand({
    settings: { duration: 60, rounds: 5 },
  });

  assert.equal(first, second);
});

test("generates a different hash when command payload changes", () => {
  const first = hashCommand({ rounds: 5 });
  const second = hashCommand({ rounds: 6 });

  assert.notEqual(first, second);
});

test("generates a different hash when actor context changes", () => {
  const first = hashCommand({ rounds: 5 });

  const second = hashCommand(
    { rounds: 5 },
    { actorUserId: "user-002" },
  );

  assert.notEqual(first, second);
});

test("generates a different hash when system context changes", () => {
  const first = hashCommand({ rounds: 5 });

  const second = hashCommand(
    { rounds: 5 },
    { isSystemCommand: true },
  );

  assert.notEqual(first, second);
});
