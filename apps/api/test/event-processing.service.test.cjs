
const { test } = require("node:test");
const assert = require("node:assert/strict");

const { ConflictException } = require("@nestjs/common");

const {
  EventProcessingService,
} = require("../test-dist/src/games/engine/event-processing.service.js");

function createClaim(overrides = {}) {
  return {
    eventId: "event-001",
    handlerKey: "test-handler",
    claimToken: "claim-token-001",
    claimedAt: new Date(),
    lockExpiresAt: new Date(Date.now() + 30_000),
    ...overrides,
  };
}

function createService({
  queryResults = [],
  executeResult = 1,
} = {}) {
  let queryIndex = 0;
  const queries = [];

  const prisma = {
    $queryRaw: async (strings, ...values) => {
      const query = {
        sql: strings.join("?"),
        values,
      };

      queries.push(query);

      return queryResults[queryIndex++] ?? [];
    },

    $executeRaw: async (strings, ...values) => {
      const query = {
        sql: strings.join("?"),
        values,
      };

      queries.push(query);

      return executeResult;
    },
  };

  return {
    service: new EventProcessingService(prisma),
    getQueries: () => queries,
    getLastQuery: () => queries.at(-1) ?? null,
  };
}

test("returns CLAIMED when a new event is reserved", async () => {
  const claim = createClaim();

  const { service } = createService({
    queryResults: [[claim]],
  });

  const result = await service.claim(
    "event-001",
    "test-handler",
  );

  assert.equal(result.status, "CLAIMED");
  assert.deepEqual(result.claim, claim);
});

test("returns ALREADY_PROCESSED for a completed event", async () => {
  const completedAt = new Date();

  const { service } = createService({
    queryResults: [
      [],
      [{
        claimState: "PROCESSED",
        completedAt,
        lockExpiresAt: null,
        attempts: 1,
        maxAttempts: 5,
        lastError: null,
      }],
    ],
  });

  const result = await service.claim(
    "event-001",
    "test-handler",
  );

  assert.equal(result.status, "ALREADY_PROCESSED");
  assert.equal(result.completedAt, completedAt);
});

test("returns BUSY when another worker owns an active claim", async () => {
  const lockExpiresAt = new Date(Date.now() + 20_000);

  const { service } = createService({
    queryResults: [
      [],
      [{
        claimState: "BUSY",
        lockExpiresAt,
        completedAt: null,
        attempts: 1,
        maxAttempts: 5,
        lastError: null,
      }],
    ],
  });

  const result = await service.claim(
    "event-001",
    "test-handler",
  );

  assert.equal(result.status, "BUSY");
  assert.equal(result.lockExpiresAt, lockExpiresAt);
});

test("marks an expired exhausted processing record as FAILED", async () => {
  const { service, getQueries } = createService({
    queryResults: [
      [],
      [{
        claimState: "EXHAUSTED",
        lockExpiresAt: null,
        completedAt: null,
        attempts: 5,
        maxAttempts: 5,
        lastError: "Previous failure",
      }],
    ],
  });

  const result = await service.claim(
    "event-001",
    "test-handler",
  );

  assert.equal(result.status, "EXHAUSTED");

  const queries = getQueries();

  assert.equal(queries.length, 3);

  const cleanupQuery = queries[1];

  assert.match(
    cleanupQuery.sql,
    /UPDATE "ProcessedEvent"/,
  );

  assert.match(
    cleanupQuery.sql,
    /'FAILED'::"EventProcessingStatus"/,
  );

  assert.match(
    cleanupQuery.sql,
    /"attempts" >= \?/,
  );

  assert.match(
    cleanupQuery.sql,
    /"lockExpiresAt" <= NOW\(\)/,
  );

  assert.match(
    cleanupQuery.sql,
    /"claimToken" = NULL/,
  );

  assert.ok(
    cleanupQuery.values.includes("event-001"),
  );

  assert.ok(
    cleanupQuery.values.includes("test-handler"),
  );

  assert.ok(
    cleanupQuery.values.includes(5),
  );
});

test("does not convert an active processing claim to FAILED", async () => {
  const lockExpiresAt = new Date(Date.now() + 20_000);

  const { service, getQueries } = createService({
    queryResults: [
      [],
      [{
        claimState: "BUSY",
        lockExpiresAt,
        completedAt: null,
        attempts: 5,
        maxAttempts: 5,
        lastError: null,
      }],
    ],
  });

  const result = await service.claim(
    "event-001",
    "test-handler",
  );

  assert.equal(result.status, "BUSY");

  const cleanupQuery = getQueries()[1];

  assert.match(
    cleanupQuery.sql,
    /"status" = 'PROCESSING'::"EventProcessingStatus"/,
  );

  assert.match(
    cleanupQuery.sql,
    /"lockExpiresAt" <= NOW\(\)/,
  );
});

test("returns EXHAUSTED when the maximum attempts are reached", async () => {
  const { service } = createService({
    queryResults: [
      [],
      [{
        claimState: "EXHAUSTED",
        lockExpiresAt: null,
        completedAt: null,
        attempts: 5,
        maxAttempts: 5,
        lastError: "Previous failure",
      }],
    ],
  });

  const result = await service.claim(
    "event-001",
    "test-handler",
  );

  assert.equal(result.status, "EXHAUSTED");
  assert.equal(result.attempts, 5);
  assert.equal(result.maxAttempts, 5);
  assert.equal(result.lastError, "Previous failure");
});

test("throws when the claim state cannot be determined", async () => {
  const { service } = createService({
    queryResults: [[], []],
  });

  await assert.rejects(
    () => service.claim("event-001", "test-handler"),
    (error) => error instanceof ConflictException,
  );
});

test("marks an event as processed with its claim token", async () => {
  const claim = createClaim();

  const { service, getLastQuery } = createService();

  await service.markProcessed(claim);

  const query = getLastQuery();

  assert.match(query.sql, /UPDATE "ProcessedEvent"/);
  assert.ok(query.values.includes(claim.claimToken));
  assert.ok(query.values.includes(claim.eventId));
  assert.ok(query.values.includes(claim.handlerKey));
});

test("rejects completion when the claim is expired or ownership changed", async () => {
  const { service } = createService({
    executeResult: 0,
  });

  await assert.rejects(
    () => service.markProcessed(createClaim()),
    (error) => error instanceof ConflictException,
  );
});

test("marks an event as failed and truncates long error messages", async () => {
  const claim = createClaim();

  const { service, getLastQuery } = createService();

  await service.markFailed(
    claim,
    new Error("x".repeat(5000)),
  );

  const query = getLastQuery();

  assert.match(query.sql, /UPDATE "ProcessedEvent"/);
  assert.ok(query.values.includes(claim.claimToken));
  assert.ok(query.values.includes("x".repeat(4000)));
});

test("rejects recording failure when the claim is no longer owned", async () => {
  const { service } = createService({
    executeResult: 0,
  });

  await assert.rejects(
    () => service.markFailed(
      createClaim(),
      new Error("Failure"),
    ),
    (error) => error instanceof ConflictException,
  );
});

test("rejects invalid event identifiers", async () => {
  const { service } = createService();

  await assert.rejects(
    () => service.claim("", "test-handler"),
    TypeError,
  );
});

test("rejects lock durations below one second", async () => {
  const { service } = createService();

  await assert.rejects(
    () => service.claim(
      "event-001",
      "test-handler",
      999,
    ),
    RangeError,
  );
});

test("rejects invalid maximum attempts", async () => {
  const { service } = createService();

  await assert.rejects(
    () => service.claim(
      "event-001",
      "test-handler",
      30_000,
      0,
    ),
    RangeError,
  );
});

test("rejects a claim without a claim token", async () => {
  const { service } = createService();

  await assert.rejects(
    () => service.markProcessed({
      eventId: "event-001",
      handlerKey: "test-handler",
      claimToken: "",
    }),
    TypeError,
  );
});
