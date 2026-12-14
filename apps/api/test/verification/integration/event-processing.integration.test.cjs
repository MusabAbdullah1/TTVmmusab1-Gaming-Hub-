const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { ConflictException } = require("@nestjs/common");

const { withPrisma } = require("../support/prisma.cjs");
const {
  EventProcessingService,
} = require("../../../test-dist/src/games/engine/event-processing.service.js");

async function withFixture(callback) {
  await withPrisma(async (prisma) => {
    const game = await prisma.game.findUnique({
      where: { key: "draw-guess" },
      select: { id: true },
    });

    assert.ok(game, "Expected existing draw-guess game");

    const suffix = randomUUID();
    const matchId = `verification-event-match-${suffix}`;
    const eventId = `verification-event-${suffix}`;
    const handlerKey = `verification-handler-${suffix}`;

    await prisma.gameMatch.create({
      data: {
        id: matchId,
        gameId: game.id,
        gameVersion: "verification",
        configVersion: "verification",
      },
    });

    try {
      await prisma.outboxEvent.create({
        data: {
          eventId,
          eventVersion: 1,
          aggregateVersion: 1,
          occurredAt: new Date(),
          matchId,
          type: "VERIFICATION_EVENT",
          payload: { verification: true },
        },
      });

      try {
        await callback({
          prisma,
          service: new EventProcessingService(prisma),
          eventId,
          handlerKey,
        });
      } finally {
        await prisma.outboxEvent.deleteMany({
          where: { eventId },
        });
      }
    } finally {
      await prisma.gameMatch.deleteMany({
        where: { id: matchId },
      });
    }
  });
}

test("claims a new event and persists its processing lease", async () => {
  await withFixture(async ({ prisma, service, eventId, handlerKey }) => {
    const result = await service.claim(eventId, handlerKey);

    assert.equal(result.status, "CLAIMED");
    assert.equal(result.claim.eventId, eventId);
    assert.equal(result.claim.handlerKey, handlerKey);
    assert.ok(result.claim.claimToken);
    assert.ok(result.claim.lockExpiresAt > new Date());

    const stored = await prisma.processedEvent.findUnique({
      where: {
        eventId_handlerKey: { eventId, handlerKey },
      },
    });

    assert.ok(stored);
    assert.equal(stored.status, "PROCESSING");
    assert.equal(stored.attempts, 1);
    assert.equal(stored.claimToken, result.claim.claimToken);
    assert.ok(stored.lockExpiresAt > new Date());
  });
});

test("allows only one worker to claim an event concurrently", async () => {
  await withFixture(async ({ service, eventId, handlerKey }) => {
    const results = await Promise.all([
      service.claim(eventId, handlerKey),
      service.claim(eventId, handlerKey),
    ]);

    assert.equal(
      results.filter((result) => result.status === "CLAIMED").length,
      1,
    );
    assert.equal(
      results.filter((result) => result.status === "BUSY").length,
      1,
    );
  });
});

test("returns ALREADY_PROCESSED after successful completion", async () => {
  await withFixture(async ({ prisma, service, eventId, handlerKey }) => {
    const first = await service.claim(eventId, handlerKey);
    assert.equal(first.status, "CLAIMED");

    await service.markProcessed(first.claim);

    const retry = await service.claim(eventId, handlerKey);

    assert.equal(retry.status, "ALREADY_PROCESSED");
    assert.ok(retry.completedAt instanceof Date);

    const stored = await prisma.processedEvent.findUnique({
      where: {
        eventId_handlerKey: { eventId, handlerKey },
      },
    });

    assert.equal(stored.status, "PROCESSED");
    assert.equal(stored.claimToken, first.claim.claimToken);
    assert.equal(stored.lockExpiresAt, null);
    assert.ok(stored.completedAt instanceof Date);
  });
});

test("returns BUSY while another worker owns an active lease", async () => {
  await withFixture(async ({ service, eventId, handlerKey }) => {
    const first = await service.claim(eventId, handlerKey);
    assert.equal(first.status, "CLAIMED");

    const second = await service.claim(eventId, handlerKey);

    assert.equal(second.status, "BUSY");
    assert.ok(second.lockExpiresAt instanceof Date);
  });
});

test("recovers an expired lease and increments attempts", async () => {
  await withFixture(async ({ prisma, service, eventId, handlerKey }) => {
    const first = await service.claim(eventId, handlerKey);
    assert.equal(first.status, "CLAIMED");

    await prisma.processedEvent.update({
      where: {
        eventId_handlerKey: { eventId, handlerKey },
      },
      data: {
        lockExpiresAt: new Date(Date.now() - 5_000),
      },
    });

    const recovered = await service.claim(eventId, handlerKey);

    assert.equal(recovered.status, "CLAIMED");
    assert.notEqual(
      recovered.claim.claimToken,
      first.claim.claimToken,
    );

    const stored = await prisma.processedEvent.findUnique({
      where: {
        eventId_handlerKey: { eventId, handlerKey },
      },
    });

    assert.equal(stored.attempts, 2);
    assert.equal(stored.claimToken, recovered.claim.claimToken);
    assert.equal(stored.status, "PROCESSING");
  });
});

test("marks an expired processing record FAILED after maximum attempts", async () => {
  await withFixture(async ({ prisma, service, eventId, handlerKey }) => {
    await service.claim(eventId, handlerKey);

    await prisma.processedEvent.update({
      where: {
        eventId_handlerKey: { eventId, handlerKey },
      },
      data: {
        attempts: 5,
        lockExpiresAt: new Date(Date.now() - 5_000),
      },
    });

    const result = await service.claim(
      eventId,
      handlerKey,
      30_000,
      5,
    );

    assert.equal(result.status, "EXHAUSTED");
    assert.equal(result.attempts, 5);
    assert.equal(result.maxAttempts, 5);

    const stored = await prisma.processedEvent.findUnique({
      where: {
        eventId_handlerKey: { eventId, handlerKey },
      },
    });

    assert.equal(stored.status, "FAILED");
    assert.equal(stored.claimToken, null);
    assert.equal(stored.lockExpiresAt, null);
  });
});

test("does not fail an active processing claim after maximum attempts", async () => {
  await withFixture(async ({ prisma, service, eventId, handlerKey }) => {
    const first = await service.claim(eventId, handlerKey);
    assert.equal(first.status, "CLAIMED");

    const activeLease = new Date(Date.now() + 60_000);

    await prisma.processedEvent.update({
      where: {
        eventId_handlerKey: { eventId, handlerKey },
      },
      data: {
        attempts: 5,
        lockExpiresAt: activeLease,
      },
    });

    const result = await service.claim(eventId, handlerKey, 30_000, 5);

    assert.equal(result.status, "BUSY");

    const stored = await prisma.processedEvent.findUnique({
      where: {
        eventId_handlerKey: { eventId, handlerKey },
      },
    });

    assert.equal(stored.status, "PROCESSING");
    assert.equal(stored.attempts, 5);
    assert.equal(stored.claimToken, first.claim.claimToken);
    assert.equal(stored.lockExpiresAt.getTime(), activeLease.getTime());
  });
});
test("records failure and permits a later retry", async () => {
  await withFixture(async ({ prisma, service, eventId, handlerKey }) => {
    const first = await service.claim(eventId, handlerKey);
    assert.equal(first.status, "CLAIMED");

    await service.markFailed(
      first.claim,
      new Error("Verification handler failed"),
    );

    const failed = await prisma.processedEvent.findUnique({
      where: {
        eventId_handlerKey: { eventId, handlerKey },
      },
    });

    assert.equal(failed.status, "FAILED");
    assert.equal(failed.lastError, "Verification handler failed");
    assert.equal(failed.claimToken, null);
    assert.equal(failed.lockExpiresAt, null);

    const retry = await service.claim(eventId, handlerKey);

    assert.equal(retry.status, "CLAIMED");

    const retried = await prisma.processedEvent.findUnique({
      where: {
        eventId_handlerKey: { eventId, handlerKey },
      },
    });

    assert.equal(retried.attempts, 2);
    assert.equal(retried.status, "PROCESSING");
    assert.equal(retried.lastError, null);
  });
});

test("rejects completion when claim ownership has changed", async () => {
  await withFixture(async ({ prisma, service, eventId, handlerKey }) => {
    const first = await service.claim(eventId, handlerKey);
    assert.equal(first.status, "CLAIMED");

    await prisma.processedEvent.update({
      where: {
        eventId_handlerKey: { eventId, handlerKey },
      },
      data: { claimToken: randomUUID() },
    });

    await assert.rejects(
      () => service.markProcessed(first.claim),
      (error) => error instanceof ConflictException,
    );
  });
});

test("marks an event processed inside an existing transaction", async () => {
  await withFixture(async ({ prisma, service, eventId, handlerKey }) => {
    const result = await service.claim(eventId, handlerKey);
    assert.equal(result.status, "CLAIMED");

    await prisma.$transaction(async (tx) => {
      await service.markProcessedInTransaction(tx, result.claim);
    });

    const stored = await prisma.processedEvent.findUnique({
      where: {
        eventId_handlerKey: { eventId, handlerKey },
      },
    });

    assert.equal(stored.status, "PROCESSED");
    assert.equal(stored.claimToken, result.claim.claimToken);
    assert.equal(stored.lockExpiresAt, null);
    assert.ok(stored.completedAt instanceof Date);
  });
});

test("rejects recording failure when claim ownership has changed", async () => {
  await withFixture(async ({ prisma, service, eventId, handlerKey }) => {
    const result = await service.claim(eventId, handlerKey);
    assert.equal(result.status, "CLAIMED");

    await prisma.processedEvent.update({
      where: {
        eventId_handlerKey: { eventId, handlerKey },
      },
      data: { claimToken: randomUUID() },
    });

    await assert.rejects(
      () => service.markFailed(
        result.claim,
        new Error("Stale worker"),
      ),
      (error) => error instanceof ConflictException,
    );
  });
});

test("rejects empty event identifiers before database access", async () => {
  const service = new EventProcessingService({});
  await assert.rejects(() => service.claim("", "handler"), TypeError);
  await assert.rejects(() => service.claim("event", "   "), TypeError);
  await assert.rejects(() => service.claim("   ", "handler"), TypeError);
});

test("rejects invalid lock durations before database access", async () => {
  const service = new EventProcessingService({});
  await assert.rejects(() => service.claim("event", "handler", 999), RangeError);
  await assert.rejects(() => service.claim("event", "handler", 1000.5), RangeError);
  await assert.rejects(() => service.claim("event", "handler", NaN), RangeError);
});

test("rejects invalid maximum attempts before database access", async () => {
  const service = new EventProcessingService({});
  await assert.rejects(() => service.claim("event", "handler", 30000, 0), RangeError);
  await assert.rejects(() => service.claim("event", "handler", 30000, -1), RangeError);
  await assert.rejects(() => service.claim("event", "handler", 30000, 1.5), RangeError);
});

test("rejects invalid claims before database access", async () => {
  const service = new EventProcessingService({});
  await assert.rejects(() => service.markProcessed(null), TypeError);
  await assert.rejects(() => service.markProcessed({
    eventId: "event",
    handlerKey: "handler",
    claimToken: " ",
  }), TypeError);
  await assert.rejects(() => service.markFailed({
    eventId: "event",
    handlerKey: "handler",
    claimToken: "",
  }, new Error("failure")), TypeError);
});

test("truncates stored failure messages to 4000 characters", async () => {
  await withFixture(async ({ prisma, service, eventId, handlerKey }) => {
    const result = await service.claim(eventId, handlerKey);
    assert.equal(result.status, "CLAIMED");

    await service.markFailed(result.claim, new Error("x".repeat(5000)));

    const stored = await prisma.processedEvent.findUnique({
      where: { eventId_handlerKey: { eventId, handlerKey } },
    });

    assert.equal(stored.lastError.length, 4000);
    assert.equal(stored.lastError, "x".repeat(4000));
    assert.equal(stored.status, "FAILED");
  });
});
