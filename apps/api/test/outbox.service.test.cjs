
const { test } = require("node:test");
const assert = require("node:assert/strict");

const { ConflictException } = require("@nestjs/common");

const {
  OutboxService,
} = require("../test-dist/src/games/engine/outbox.service.js");

function createEvent(overrides = {}) {
  return {
    eventId: "event-001",
    eventVersion: 1,
    aggregateVersion: 1,
    occurredAt: new Date("2026-12-12T10:00:00.000Z"),
    matchId: "match-001",
    type: "match.started",
    payload: {
      roomId: "room-001",
      playerCount: 2,
    },
    ...overrides,
  };
}

function createService({ existingEvent = null } = {}) {
  const calls = {
    upsert: [],
  };

  const tx = {
    outboxEvent: {
      upsert: async (args) => {
        calls.upsert.push(args);

        return existingEvent ?? {
          id: "outbox-001",
          ...args.create,
          status: "PENDING",
          attempts: 0,
          maxAttempts: 5,
          nextAttemptAt: null,
          lockedAt: null,
          processedAt: null,
          lastError: null,
          createdAt: new Date(),
        };
      },
    },
  };

  return {
    service: new OutboxService({}),
    tx,
    calls,
  };
}

test("creates a new outbox event", async () => {
  const { service, tx, calls } = createService();

  const event = createEvent();

  const result = await service.enqueue(tx, event);

  assert.equal(result.eventId, event.eventId);
  assert.equal(result.matchId, event.matchId);
  assert.equal(result.type, event.type);
  assert.equal(calls.upsert.length, 1);
});

test("uses eventId as the idempotency key", async () => {
  const { service, tx, calls } = createService();

  await service.enqueue(tx, createEvent());

  assert.deepEqual(calls.upsert[0].where, {
    eventId: "event-001",
  });
});

test("does not update an existing event during upsert", async () => {
  const { service, tx, calls } = createService();

  await service.enqueue(tx, createEvent());

  assert.deepEqual(calls.upsert[0].update, {});
});

test("accepts an existing event with identical content", async () => {
  const event = createEvent();

  const existingEvent = {
    id: "outbox-001",
    ...event,
    status: "PENDING",
    attempts: 0,
    maxAttempts: 5,
    nextAttemptAt: null,
    lockedAt: null,
    processedAt: null,
    lastError: null,
    createdAt: new Date(),
  };

  const { service, tx } = createService({
    existingEvent,
  });

  const result = await service.enqueue(tx, event);

  assert.equal(result.eventId, event.eventId);
});

test("rejects reuse of eventId with different event content", async () => {
  const existingEvent = {
    id: "outbox-001",
    ...createEvent(),
    status: "PENDING",
    attempts: 0,
    maxAttempts: 5,
    nextAttemptAt: null,
    lockedAt: null,
    processedAt: null,
    lastError: null,
    createdAt: new Date(),
  };

  const { service, tx } = createService({
    existingEvent,
  });

  await assert.rejects(
    () =>
      service.enqueue(
        tx,
        createEvent({
          payload: {
            roomId: "different-room",
          },
        }),
      ),
    (error) => error instanceof ConflictException,
  );
});

test("rejects reuse of eventId with a different event version", async () => {
  const existingEvent = {
    id: "outbox-001",
    ...createEvent(),
    status: "PENDING",
    attempts: 0,
    maxAttempts: 5,
    nextAttemptAt: null,
    lockedAt: null,
    processedAt: null,
    lastError: null,
    createdAt: new Date(),
  };

  const { service, tx } = createService({
    existingEvent,
  });

  await assert.rejects(
    () =>
      service.enqueue(
        tx,
        createEvent({
          eventVersion: 2,
        }),
      ),
    (error) => error instanceof ConflictException,
  );
});

function createRawService({
  queryResults = [],
  executeResult = 0,
} = {}) {
  const calls = {
    queryRaw: [],
    executeRaw: [],
    transaction: 0,
  };

  let queryIndex = 0;

  const tx = {
    $queryRaw: async (strings, ...values) => {
      calls.queryRaw.push({
        sql: strings.join("?"),
        values,
      });

      return queryResults[queryIndex++] ?? [];
    },

    $executeRaw: async (strings, ...values) => {
      calls.executeRaw.push({
        sql: strings.join("?"),
        values,
      });

      return executeResult;
    },
  };

  const prisma = {
    $queryRaw: tx.$queryRaw,
    $executeRaw: tx.$executeRaw,

    $transaction: async (callback) => {
      calls.transaction++;
      return callback(tx);
    },
  };

  return {
    service: new OutboxService(prisma),
    calls,
  };
}

const SUPPORTED_EVENT_TYPES = ["match.started"];

test("claims due events inside a transaction", async () => {
  const event = {
    ...createEvent(),
    id: "outbox-001",
    lockedAt: new Date(),
  };

  const { service, calls } = createRawService({
    queryResults: [[event]],
  });

  const results = await service.claimBatch(
    10,
    30_000,
    SUPPORTED_EVENT_TYPES,
  );

  assert.equal(results.length, 1);
  assert.equal(results[0].eventId, "event-001");
  assert.equal(calls.transaction, 1);
  assert.equal(calls.executeRaw.length, 1);
  assert.equal(calls.queryRaw.length, 1);
});

test("filters exhausted events by supported event types", async () => {
  const { service, calls } = createRawService();

  await service.claimBatch(10, 30_000, SUPPORTED_EVENT_TYPES);

  assert.match(
    calls.executeRaw[0].sql,
    /"type" IN/,
  );

  assert.ok(
    calls.executeRaw[0].values.includes("match.started"),
  );
});

test("filters claim candidates by supported event types", async () => {
  const { service, calls } = createRawService();

  await service.claimBatch(10, 30_000, SUPPORTED_EVENT_TYPES);

  assert.match(
    calls.queryRaw[0].sql,
    /"type" IN/,
  );

  assert.ok(
    calls.queryRaw[0].values.includes("match.started"),
  );
});

test("uses SKIP LOCKED when claiming events", async () => {
  const { service, calls } = createRawService();

  await service.claimBatch(10, 30_000, SUPPORTED_EVENT_TYPES);

  assert.match(
    calls.queryRaw[0].sql,
    /FOR UPDATE SKIP LOCKED/,
  );
});

test("increments attempts when claiming events", async () => {
  const { service, calls } = createRawService();

  await service.claimBatch(10, 30_000, SUPPORTED_EVENT_TYPES);

  assert.match(
    calls.queryRaw[0].sql,
    /"attempts" = event\."attempts" \+ 1/,
  );
});

test("does not claim events when no supported event types exist", async () => {
  const { service, calls } = createRawService();

  const results = await service.claimBatch(10, 30_000, []);

  assert.deepEqual(results, []);
  assert.equal(calls.transaction, 0);
  assert.equal(calls.queryRaw.length, 0);
  assert.equal(calls.executeRaw.length, 0);
});

test("rejects invalid batch limits", async () => {
  const { service } = createRawService();

  await assert.rejects(
    () => service.claimBatch(0),
    RangeError,
  );

  await assert.rejects(
    () => service.claimBatch(501),
    RangeError,
  );

  await assert.rejects(
    () => service.claimBatch(1.5),
    RangeError,
  );
});

test("rejects invalid claim lock duration", async () => {
  const { service } = createRawService();

  await assert.rejects(
    () => service.claimBatch(10, 999),
    RangeError,
  );
});

test("marks an event as processed with the matching lock token", async () => {
  const processedAt = new Date();

  const { service, calls } = createRawService({
    queryResults: [[
      {
        eventId: "event-001",
        processedAt,
      },
    ]],
  });

  const lockedAt = new Date();

  const result = await service.markProcessed(
    "event-001",
    lockedAt,
  );

  assert.equal(result.success, true);
  assert.equal(result.eventId, "event-001");
  assert.equal(result.processedAt, processedAt);

  assert.match(
    calls.queryRaw[0].sql,
    /"status" = 'PROCESSING'/,
  );

  assert.ok(
    calls.queryRaw[0].values.includes(lockedAt),
  );
});

test("rejects marking an event processed when ownership is lost", async () => {
  const { service } = createRawService({
    queryResults: [[]],
  });

  await assert.rejects(
    () =>
      service.markProcessed(
        "event-001",
        new Date(),
      ),
    ConflictException,
  );
});

test("rejects an invalid lock token when marking processed", async () => {
  const { service } = createRawService();

  await assert.rejects(
    () =>
      service.markProcessed(
        "event-001",
        null,
      ),
    TypeError,
  );
});

test("records a failed event and calculates retry delay atomically", async () => {
  const { service, calls } = createRawService({
    queryResults: [[
      {
        eventId: "event-001",
        attempts: 1,
        maxAttempts: 5,
      },
    ]],
  });

  const lockedAt = new Date();

  const result = await service.markFailedOrRetry(
    "event-001",
    lockedAt,
    new Error("Temporary failure"),
  );

  assert.equal(result.success, false);
  assert.equal(result.eventId, "event-001");
  assert.equal(result.error, "Temporary failure");

  const query = calls.queryRaw[0];

  assert.match(query.sql, /"status" = CASE/);
  assert.match(query.sql, /"nextAttemptAt" = CASE/);
  assert.match(query.sql, /POWER/);
  assert.match(query.sql, /"lockedAt" = \?/);

  assert.ok(query.values.includes(lockedAt));
  assert.ok(query.values.includes("Temporary failure"));
});

test("truncates long outbox error messages", async () => {
  const { service, calls } = createRawService({
    queryResults: [[
      {
        eventId: "event-001",
        attempts: 1,
        maxAttempts: 5,
      },
    ]],
  });

  await service.markFailedOrRetry(
    "event-001",
    new Date(),
    new Error("x".repeat(5000)),
  );

  assert.ok(
    calls.queryRaw[0].values.includes("x".repeat(4000)),
  );
});

test("rejects recording failure when ownership is lost", async () => {
  const { service } = createRawService({
    queryResults: [[]],
  });

  await assert.rejects(
    () =>
      service.markFailedOrRetry(
        "event-001",
        new Date(),
        new Error("Failure"),
      ),
    ConflictException,
  );
});

test("rejects invalid retry policies", async () => {
  const { service } = createRawService();

  await assert.rejects(
    () =>
      service.markFailedOrRetry(
        "event-001",
        new Date(),
        new Error("Failure"),
        {
          maxAttempts: 0,
          initialDelayMs: 1000,
          maxDelayMs: 60_000,
          backoffMultiplier: 2,
        },
      ),
    RangeError,
  );
});
