
const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  OutboxDispatcherService,
} = require("../test-dist/src/games/engine/outbox-dispatcher.service.js");

const {
  EventHandlerRegistry,
} = require("../test-dist/src/games/engine/events/event-handler.registry.js");

const {
  MatchEventType,
} = require("../test-dist/src/games/engine/events/event.types.js");

function createEvent(overrides = {}) {
  return {
    id: "outbox-001",
    eventId: "event-001",
    eventVersion: 1,
    aggregateVersion: 1,
    occurredAt: new Date(),
    matchId: "match-001",
    type: MatchEventType.MATCH_STARTED,
    payload: { roomId: "room-001" },
    status: "PROCESSING",
    attempts: 1,
    maxAttempts: 5,
    nextAttemptAt: null,
    lockedAt: new Date(),
    processedAt: null,
    lastError: null,
    createdAt: new Date(),
    ...overrides,
  };
}

function createHandler(overrides = {}, calls = null) {
  const customHandle = overrides.handle;

  return {
    handlerKey: "test-handler",
    eventTypes: [MatchEventType.MATCH_STARTED],
    ...overrides,

    handle: async (...args) => {
      if (calls) {
        calls.handler += 1;
      }

      if (customHandle) {
        return customHandle(...args);
      }
    },
  };
}

function createHarness({
  events = [createEvent()],
  handlers = [{}],
  claimResult = {
    status: "CLAIMED",
    claim: {
      eventId: "event-001",
      handlerKey: "test-handler",
      claimToken: "claim-token",
      claimedAt: new Date(),
      lockExpiresAt: new Date(Date.now() + 30_000),
    },
  },
  markProcessedResult = {
    eventId: "event-001",
    success: true,
    processedAt: new Date(),
  },
} = {}) {
  const calls = {
    claimBatch: [],
    claim: [],
    handler: 0,
    handlerProcessed: [],
    handlerFailed: [],
    outboxProcessed: [],
    outboxFailed: [],
  };

  const outboxService = {
    claimBatch: async (...args) => {
      calls.claimBatch.push(args);
      return events;
    },

    markProcessed: async (...args) => {
      calls.outboxProcessed.push(args);
      return markProcessedResult;
    },

    markFailedOrRetry: async (...args) => {
      calls.outboxFailed.push(args);

      return {
        eventId: args[0],
        success: false,
        processedAt: null,
        error: String(args[2]),
      };
    },
  };

  const eventProcessingService = {
    claim: async (...args) => {
      calls.claim.push(args);
      return claimResult;
    },

    markProcessed: async (...args) => {
      calls.handlerProcessed.push(args);
    },

    markFailed: async (...args) => {
      calls.handlerFailed.push(args);
    },
  };

  const registeredHandlers = handlers.map((handler) =>
    createHandler(handler, calls),
  );

  const registry = new EventHandlerRegistry(registeredHandlers);

  const service = new OutboxDispatcherService(
    outboxService,
    eventProcessingService,
    registry,
  );

  return {
    service,
    calls,
  };
}

test("dispatches an event and marks it processed", async () => {
  const { service, calls } = createHarness();

  const results = await service.dispatchBatch();

  assert.equal(results.length, 1);
  assert.equal(results[0].success, true);
  assert.equal(calls.handler, 1);
  assert.equal(calls.handlerProcessed.length, 1);
  assert.equal(calls.outboxProcessed.length, 1);
  assert.equal(calls.outboxFailed.length, 0);
});

test("passes the correct event envelope to the handler", async () => {
  let receivedEvent = null;

  const { service } = createHarness({
    handlers: [
      {
        handle: async (event) => {
          receivedEvent = event;
        },
      },
    ],
  });

  await service.dispatchBatch();

  assert.equal(receivedEvent.eventId, "event-001");
  assert.equal(receivedEvent.matchId, "match-001");
  assert.equal(receivedEvent.type, MatchEventType.MATCH_STARTED);
  assert.deepEqual(receivedEvent.payload, {
    roomId: "room-001",
  });
});

test("skips handler execution when the event was already processed", async () => {
  const { service, calls } = createHarness({
    claimResult: {
      status: "ALREADY_PROCESSED",
      completedAt: new Date(),
    },
  });

  const results = await service.dispatchBatch();

  assert.equal(results[0].success, true);
  assert.equal(calls.handler, 0);
  assert.equal(calls.handlerProcessed.length, 0);
  assert.equal(calls.outboxProcessed.length, 1);
});

test("retries when another worker currently owns the handler claim", async () => {
  const { service, calls } = createHarness({
    claimResult: {
      status: "BUSY",
      lockExpiresAt: new Date(Date.now() + 20_000),
    },
  });

  const results = await service.dispatchBatch();

  assert.equal(results[0].success, false);
  assert.equal(calls.handler, 0);
  assert.equal(calls.outboxFailed.length, 1);
  assert.equal(calls.outboxProcessed.length, 0);
});

test("permanently fails when handler attempts are exhausted", async () => {
  const { service, calls } = createHarness({
    claimResult: {
      status: "EXHAUSTED",
      attempts: 5,
      maxAttempts: 5,
      lastError: "Previous failure",
    },
  });

  const results = await service.dispatchBatch();

  assert.equal(results[0].success, false);
  assert.equal(calls.handler, 0);
  assert.equal(calls.outboxFailed.length, 1);

  const policy = calls.outboxFailed[0][3];

  assert.equal(policy.maxAttempts, 1);
});

test("records handler failure and schedules outbox retry", async () => {
  const { service, calls } = createHarness({
    handlers: [
      {
        handle: async () => {
          throw new Error("Handler failure");
        },
      },
    ],
  });

  const results = await service.dispatchBatch();

  assert.equal(results[0].success, false);
  assert.equal(calls.handler, 1);
  assert.equal(calls.handlerFailed.length, 1);
  assert.equal(calls.outboxFailed.length, 1);
  assert.equal(calls.outboxProcessed.length, 0);
});

test("does not execute unsupported event types", async () => {
  const { service, calls } = createHarness({
    events: [
      createEvent({
        type: "unsupported.event",
      }),
    ],
  });

  const results = await service.dispatchBatch();

  assert.equal(results[0].success, false);
  assert.equal(calls.handler, 0);
  assert.equal(calls.claim.length, 0);
  assert.equal(calls.outboxFailed.length, 1);
  assert.equal(calls.outboxFailed[0][3].maxAttempts, 1);
});

test("permanently fails events with invalid payloads", async () => {
  const { service, calls } = createHarness({
    events: [
      createEvent({
        payload: null,
      }),
    ],
  });

  const results = await service.dispatchBatch();

  assert.equal(results[0].success, false);
  assert.equal(calls.handler, 0);
  assert.equal(calls.claim.length, 0);
  assert.equal(calls.outboxFailed[0][3].maxAttempts, 1);
});

test("does not attempt failure update when lock token is missing", async () => {
  const { service, calls } = createHarness({
    events: [
      createEvent({
        lockedAt: null,
      }),
    ],
  });

  const results = await service.dispatchBatch();

  assert.equal(results[0].success, false);
  assert.equal(calls.handler, 0);
  assert.equal(calls.outboxFailed.length, 0);
  assert.equal(calls.outboxProcessed.length, 0);
});

test("does not claim events when no handlers are registered", async () => {
  const { service, calls } = createHarness({
    handlers: [],
  });

  const results = await service.dispatchBatch();

  assert.deepEqual(results, []);
  assert.equal(calls.claimBatch.length, 0);
  assert.equal(calls.claim.length, 0);
  assert.equal(calls.handler, 0);
  assert.equal(calls.outboxFailed.length, 0);
  assert.equal(calls.outboxProcessed.length, 0);
});

test("respects the requested batch limit and supported event types", async () => {
  const { service, calls } = createHarness();

  await service.dispatchBatch(7);

  assert.equal(calls.claimBatch[0][0], 7);
  assert.equal(calls.claimBatch[0][1], 30_000);
  assert.deepEqual(calls.claimBatch[0][2], [
    MatchEventType.MATCH_STARTED,
  ]);
});

test("returns an empty result when no events are available", async () => {
  const { service, calls } = createHarness({
    events: [],
  });

  const results = await service.dispatchBatch();

  assert.deepEqual(results, []);
  assert.equal(calls.handler, 0);
  assert.equal(calls.outboxProcessed.length, 0);
  assert.equal(calls.outboxFailed.length, 0);
});
