const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const { withPrisma } = require("../support/prisma.cjs");
const {
  OutboxService,
} = require("../../../test-dist/src/games/engine/outbox.service.js");
const {
  OutboxDispatcherService,
} = require("../../../test-dist/src/games/engine/outbox-dispatcher.service.js");
const {
  EventProcessingService,
} = require("../../../test-dist/src/games/engine/event-processing.service.js");
const {
  EventHandlerRegistry,
} = require("../../../test-dist/src/games/engine/events/event-handler.registry.js");
const {
  MatchEventType,
} = require("../../../test-dist/src/games/engine/events/event.types.js");

async function withDispatcherFixture(callback) {
  await withPrisma(async (prisma) => {
    const game = await prisma.game.findUnique({
      where: { key: "draw-guess" },
      select: { id: true },
    });

    assert.ok(game, "Expected existing draw-guess game");

    const suffix = randomUUID();
    const matchId = `verification-dispatch-match-${suffix}`;
    const eventId = `verification-dispatch-event-${suffix}`;

    await prisma.gameMatch.create({
      data: {
        id: matchId,
        gameId: game.id,
        gameVersion: "verification",
        configVersion: "verification",
      },
    });

    const outboxService = new OutboxService(prisma);
    const eventProcessingService = new EventProcessingService(prisma);

    try {
      await prisma.outboxEvent.create({
        data: {
          eventId,
          eventVersion: 1,
          aggregateVersion: 1,
          occurredAt: new Date(),
          matchId,
          type: MatchEventType.MATCH_CREATED,
          payload: { verification: true },
        },
      });

      await callback({
        prisma,
        eventId,
        matchId,
        outboxService,
        eventProcessingService,
        createDispatcher(handlers) {
          const registry = new EventHandlerRegistry(handlers);
          return new OutboxDispatcherService(
            outboxService,
            eventProcessingService,
            registry,
          );
        },
      });
    } finally {
      await prisma.outboxEvent.deleteMany({ where: { eventId } });
      await prisma.gameMatch.deleteMany({ where: { id: matchId } });
    }
  });
}

function createHandler(handlerKey, handle, eventTypes = [MatchEventType.MATCH_CREATED]) {
  return {
    handlerKey,
    eventTypes,
    handle,
  };
}

test("dispatches an event and records handler and outbox completion", async () => {
  await withDispatcherFixture(async ({
    prisma,
    eventId,
    createDispatcher,
  }) => {
    let calls = 0;
    let receivedEvent = null;
    let receivedClaim = null;

    const dispatcher = createDispatcher([
      createHandler("verification.dispatch.success", async (event, context) => {
        calls += 1;
        receivedEvent = event;
        receivedClaim = context.claim;
      }),
    ]);

    const results = await dispatcher.dispatchBatch();

    assert.equal(results.length, 1);
    assert.equal(results[0].eventId, eventId);
    assert.equal(results[0].success, true);
    assert.ok(results[0].processedAt);
    assert.equal(calls, 1);
    assert.equal(receivedEvent.eventId, eventId);
    assert.equal(receivedEvent.type, MatchEventType.MATCH_CREATED);
    assert.equal(receivedClaim.eventId, eventId);

    const outbox = await prisma.outboxEvent.findUnique({
      where: { eventId },
    });
    assert.equal(outbox.status, "PROCESSED");
    assert.ok(outbox.processedAt);
    assert.equal(outbox.lockedAt, null);

    const processed = await prisma.processedEvent.findUnique({
      where: {
        eventId_handlerKey: {
          eventId,
          handlerKey: "verification.dispatch.success",
        },
      },
    });
    assert.equal(processed.status, "PROCESSED");
    assert.ok(processed.completedAt);
  });
});

test("does not execute a handler again when its event was already processed", async () => {
  await withDispatcherFixture(async ({
    eventId,
    eventProcessingService,
    createDispatcher,
  }) => {
    const handlerKey = "verification.dispatch.duplicate";
    const claim = await eventProcessingService.claim(eventId, handlerKey);
    assert.equal(claim.status, "CLAIMED");
    await eventProcessingService.markProcessed(claim.claim);

    let calls = 0;
    const dispatcher = createDispatcher([
      createHandler(handlerKey, async () => {
        calls += 1;
      }),
    ]);

    const results = await dispatcher.dispatchBatch();

    assert.equal(results.length, 1);
    assert.equal(results[0].success, true);
    assert.equal(calls, 0);
  });
});

test("returns the event to retry when its handler is already busy", async () => {
  await withDispatcherFixture(async ({
    prisma,
    eventId,
    eventProcessingService,
    createDispatcher,
  }) => {
    const handlerKey = "verification.dispatch.busy";
    const claim = await eventProcessingService.claim(eventId, handlerKey);
    assert.equal(claim.status, "CLAIMED");

    let calls = 0;
    const dispatcher = createDispatcher([
      createHandler(handlerKey, async () => {
        calls += 1;
      }),
    ]);

    const results = await dispatcher.dispatchBatch();

    assert.equal(results.length, 1);
    assert.equal(results[0].success, false);
    assert.match(results[0].error, /currently processing/);
    assert.equal(calls, 0);

    const outbox = await prisma.outboxEvent.findUnique({
      where: { eventId },
    });
    assert.equal(outbox.status, "PENDING");
    assert.equal(outbox.attempts, 1);

    const processed = await prisma.processedEvent.findUnique({
      where: {
        eventId_handlerKey: { eventId, handlerKey },
      },
    });
    assert.equal(processed.status, "PROCESSING");
    assert.equal(processed.claimToken, claim.claim.claimToken);
  });
});

test("permanently fails an event when handler attempts are exhausted", async () => {
  await withDispatcherFixture(async ({
    prisma,
    eventId,
    eventProcessingService,
    createDispatcher,
  }) => {
    const handlerKey = "verification.dispatch.exhausted";
    const claim = await eventProcessingService.claim(eventId, handlerKey);
    assert.equal(claim.status, "CLAIMED");

    await prisma.processedEvent.update({
      where: {
        eventId_handlerKey: { eventId, handlerKey },
      },
      data: {
        attempts: 5,
        lockExpiresAt: new Date(Date.now() - 5_000),
      },
    });

    let calls = 0;
    const dispatcher = createDispatcher([
      createHandler(handlerKey, async () => {
        calls += 1;
      }),
    ]);

    const results = await dispatcher.dispatchBatch();

    assert.equal(results.length, 1);
    assert.equal(results[0].success, false);
    assert.match(results[0].error, /exhausted/i);
    assert.equal(calls, 0);

    const processed = await prisma.processedEvent.findUnique({
      where: {
        eventId_handlerKey: { eventId, handlerKey },
      },
    });
    assert.equal(processed.status, "FAILED");
    assert.equal(processed.attempts, 5);

    const outbox = await prisma.outboxEvent.findUnique({
      where: { eventId },
    });
    assert.equal(outbox.status, "FAILED");
    assert.equal(outbox.nextAttemptAt, null);
    assert.equal(outbox.lockedAt, null);
  });
});
test("records handler failure and schedules the outbox event for retry", async () => {
  await withDispatcherFixture(async ({
    prisma,
    eventId,
    createDispatcher,
  }) => {
    const handlerKey = "verification.dispatch.failure";
    const dispatcher = createDispatcher([
      createHandler(handlerKey, async () => {
        throw new Error("verification handler failure");
      }),
    ]);

    const results = await dispatcher.dispatchBatch();

    assert.equal(results.length, 1);
    assert.equal(results[0].success, false);
    assert.match(results[0].error, /verification handler failure/);

    const outbox = await prisma.outboxEvent.findUnique({
      where: { eventId },
    });
    assert.equal(outbox.status, "PENDING");
    assert.equal(outbox.lastError, "verification handler failure");
    assert.equal(outbox.lockedAt, null);
    assert.ok(outbox.nextAttemptAt);

    const processed = await prisma.processedEvent.findUnique({
      where: {
        eventId_handlerKey: { eventId, handlerKey },
      },
    });
    assert.equal(processed.status, "FAILED");
    assert.equal(processed.lastError, "verification handler failure");
    assert.equal(processed.claimToken, null);
  });
});

test("permanently fails an event with an invalid payload", async () => {
  await withDispatcherFixture(async ({
    prisma,
    eventId,
    createDispatcher,
  }) => {
    await prisma.outboxEvent.update({
      where: { eventId },
      data: { payload: ["invalid"] },
    });

    const dispatcher = createDispatcher([
      createHandler("verification.dispatch.invalid-payload", async () => {
        assert.fail("Invalid payload must not reach the handler.");
      }),
    ]);

    const results = await dispatcher.dispatchBatch();

    assert.equal(results.length, 1);
    assert.equal(results[0].success, false);
    assert.match(results[0].error, /Invalid payload/);

    const outbox = await prisma.outboxEvent.findUnique({
      where: { eventId },
    });
    assert.equal(outbox.status, "FAILED");
    assert.equal(outbox.attempts, 1);
    assert.equal(outbox.nextAttemptAt, null);
    assert.equal(outbox.lockedAt, null);
  });
});

test("does not claim event types unsupported by registered handlers", async () => {
  await withDispatcherFixture(async ({
    prisma,
    eventId,
    createDispatcher,
  }) => {
    await prisma.outboxEvent.update({
      where: { eventId },
      data: { type: MatchEventType.MATCH_STARTED },
    });

    let calls = 0;
    const dispatcher = createDispatcher([
      createHandler("verification.dispatch.supported-only", async () => {
        calls += 1;
      }, [MatchEventType.MATCH_CREATED]),
    ]);

    const results = await dispatcher.dispatchBatch();

    assert.deepEqual(results, []);
    assert.equal(calls, 0);

    const outbox = await prisma.outboxEvent.findUnique({
      where: { eventId },
    });
    assert.equal(outbox.status, "PENDING");
    assert.equal(outbox.attempts, 0);
  });
});
test("does not claim events when no handlers are registered", async () => {
  await withDispatcherFixture(async ({
    prisma,
    eventId,
    createDispatcher,
  }) => {
    const dispatcher = createDispatcher([]);
    const results = await dispatcher.dispatchBatch();

    assert.deepEqual(results, []);

    const outbox = await prisma.outboxEvent.findUnique({
      where: { eventId },
    });
    assert.equal(outbox.status, "PENDING");
    assert.equal(outbox.attempts, 0);
  });
});

test("dispatches to every registered handler for the event type", async () => {
  await withDispatcherFixture(async ({
    prisma,
    eventId,
    createDispatcher,
  }) => {
    const calls = [];
    const dispatcher = createDispatcher([
      createHandler("verification.dispatch.first", async () => {
        calls.push("first");
      }),
      createHandler("verification.dispatch.second", async () => {
        calls.push("second");
      }),
    ]);

    const results = await dispatcher.dispatchBatch();

    assert.equal(results.length, 1);
    assert.equal(results[0].success, true);
    assert.deepEqual(calls, ["first", "second"]);

    const processed = await prisma.processedEvent.findMany({
      where: { eventId },
      orderBy: { handlerKey: "asc" },
    });
    assert.equal(processed.length, 2);
    assert.ok(processed.every((record) => record.status === "PROCESSED"));
  });
});
