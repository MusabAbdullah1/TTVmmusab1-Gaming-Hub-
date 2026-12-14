const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { ConflictException } = require("@nestjs/common");

const { withPrisma } = require("../support/prisma.cjs");
const {
  OutboxService,
} = require("../../../test-dist/src/games/engine/outbox.service.js");

async function withOutboxFixture(callback) {
  await withPrisma(async (prisma) => {
    const suffix = randomUUID();
    const matchId = `verification-outbox-match-${suffix}`;
    const eventId = `verification-outbox-event-${suffix}`;
    const game = await prisma.game.findUnique({
      where: { key: "draw-guess" },
      select: { id: true },
    });

    if (!game) {
      throw new Error("Required test game draw-guess was not found.");
    }

    const service = new OutboxService(prisma);

    const event = {
      eventId,
      eventVersion: 1,
      aggregateVersion: 1,
      occurredAt: new Date(),
      matchId,
      type: `verification.outbox.${suffix}`,
      payload: { verification: true, nested: { value: 7 } },
    };

    try {
      await prisma.gameMatch.create({
        data: {
          id: matchId,
          gameId: game.id,
          gameVersion: "verification",
          configVersion: "verification",
        },
      });

      await callback({ prisma, service, matchId, eventId, event });
    } finally {
      await prisma.outboxEvent.deleteMany({ where: { matchId } });
      await prisma.gameMatch.deleteMany({ where: { id: matchId } });
    }
  });
}

test("enqueue persists an event and returns the existing row for identical content", async () => {
  await withOutboxFixture(async ({ prisma, service, event }) => {
    const first = await prisma.$transaction((tx) => service.enqueue(tx, event));
    const second = await prisma.$transaction((tx) => service.enqueue(tx, event));

    assert.equal(first.eventId, event.eventId);
    assert.equal(second.id, first.id);
    assert.deepEqual(second.payload, event.payload);
    assert.equal(
      await prisma.outboxEvent.count({ where: { eventId: event.eventId } }),
      1,
    );
  });
});

test("enqueue rejects reuse of an eventId with different content", async () => {
  await withOutboxFixture(async ({ prisma, service, event }) => {
    await prisma.$transaction((tx) => service.enqueue(tx, event));

    const changedEvent = {
      ...event,
      payload: { verification: true, nested: { value: 8 } },
    };

    await assert.rejects(
      () => prisma.$transaction((tx) => service.enqueue(tx, changedEvent)),
      (error) => error instanceof ConflictException,
    );

    assert.equal(
      await prisma.outboxEvent.count({ where: { eventId: event.eventId } }),
      1,
    );
  });
});

test("enqueue rejects reuse of eventId with a different event version", async () => {
  await withOutboxFixture(async ({ prisma, service, event }) => {
    await prisma.$transaction((tx) => service.enqueue(tx, event));

    await assert.rejects(
      () => prisma.$transaction((tx) => service.enqueue(tx, {
        ...event,
        eventVersion: event.eventVersion + 1,
      })),
      (error) => error instanceof ConflictException,
    );

    const stored = await prisma.outboxEvent.findUnique({
      where: { eventId: event.eventId },
    });
    assert.equal(stored.eventVersion, event.eventVersion);
  });
});

test("markFailedOrRetry rejects a claim after ownership is changed", async () => {
  await withOutboxFixture(async ({ prisma, service, event, eventId }) => {
    await prisma.$transaction((tx) => service.enqueue(tx, event));
    const [claimed] = await service.claimBatch(1, 30_000, [event.type]);

    const changedLock = new Date(claimed.lockedAt.getTime() + 1);
    await prisma.outboxEvent.update({
      where: { eventId },
      data: { lockedAt: changedLock },
    });

    await assert.rejects(
      () => service.markFailedOrRetry(
        eventId,
        claimed.lockedAt,
        new Error("Stale claim"),
      ),
      (error) => error instanceof ConflictException,
    );

    const stored = await prisma.outboxEvent.findUnique({ where: { eventId } });
    assert.equal(stored.status, "PROCESSING");
    assert.equal(stored.lockedAt.getTime(), changedLock.getTime());
  });
});

test("rejects invalid retry policies without changing the event", async () => {
  await withOutboxFixture(async ({ prisma, service, event, eventId }) => {
    await prisma.$transaction((tx) => service.enqueue(tx, event));

    const invalidPolicies = [
      { maxAttempts: 0, initialDelayMs: 1000, maxDelayMs: 5000, backoffMultiplier: 2 },
      { maxAttempts: 3, initialDelayMs: -1, maxDelayMs: 5000, backoffMultiplier: 2 },
      { maxAttempts: 3, initialDelayMs: 1000, maxDelayMs: -1, backoffMultiplier: 2 },
      { maxAttempts: 3, initialDelayMs: 1000, maxDelayMs: 5000, backoffMultiplier: 0.5 },
    ];

    for (const policy of invalidPolicies) {
      await assert.rejects(
        () => service.markFailedOrRetry(
          eventId,
          new Date(),
          new Error("Invalid policy"),
          policy,
        ),
        RangeError,
      );
    }

    const stored = await prisma.outboxEvent.findUnique({ where: { eventId } });
    assert.equal(stored.status, "PENDING");
    assert.equal(stored.attempts, 0);
  });
});

test("rejects invalid claim batch limits and lock durations", async () => {
  await withOutboxFixture(async ({ prisma, service, event, eventId }) => {
    await prisma.$transaction((tx) => service.enqueue(tx, event));

    for (const limit of [0, 501, 1.5]) {
      await assert.rejects(
        () => service.claimBatch(limit, 30_000, [event.type]),
        RangeError,
      );
    }

    for (const duration of [999, 1000.5, NaN]) {
      await assert.rejects(
        () => service.claimBatch(10, duration, [event.type]),
        RangeError,
      );
    }

    const stored = await prisma.outboxEvent.findUnique({ where: { eventId } });
    assert.equal(stored.status, "PENDING");
    assert.equal(stored.attempts, 0);
  });
});

test("markProcessed rejects an expired claim", async () => {
  await withOutboxFixture(async ({ prisma, service, event, eventId }) => {
    await prisma.$transaction((tx) => service.enqueue(tx, event));
    const [claimed] = await service.claimBatch(1, 1_000, [event.type]);

    const expiredLock = new Date(Date.now() - 5_000);
    await prisma.outboxEvent.update({
      where: { eventId },
      data: { lockedAt: expiredLock },
    });

    await assert.rejects(
      () => service.markProcessed(eventId, expiredLock, 1_000),
      (error) => error instanceof ConflictException,
    );

    const stored = await prisma.outboxEvent.findUnique({ where: { eventId } });
    assert.equal(stored.status, "PROCESSING");
    assert.equal(stored.lockedAt.getTime(), expiredLock.getTime());
  });
});
test("claimBatch claims only supported event types and increments attempts", async () => {
  await withOutboxFixture(async ({ prisma, service, event, eventId }) => {
    await prisma.$transaction((tx) => service.enqueue(tx, event));

    const unsupported = {
      ...event,
      eventId: `${eventId}-unsupported`,
      type: "unsupported.event",
    };
    await prisma.$transaction((tx) => service.enqueue(tx, unsupported));

    const claimed = await service.claimBatch(10, 30_000, [event.type]);

    assert.equal(claimed.length, 1);
    assert.equal(claimed[0].eventId, eventId);
    assert.equal(claimed[0].status, "PROCESSING");
    assert.equal(claimed[0].attempts, 1);
    assert.ok(claimed[0].lockedAt);

    const untouched = await prisma.outboxEvent.findUnique({
      where: { eventId: unsupported.eventId },
    });
    assert.equal(untouched.status, "PENDING");
    assert.equal(untouched.attempts, 0);
  });
});

test("claimBatch returns no events when no supported event types are supplied", async () => {
  await withOutboxFixture(async ({ prisma, service, event }) => {
    await prisma.$transaction((tx) => service.enqueue(tx, event));

    assert.deepEqual(await service.claimBatch(), []);
    assert.deepEqual(await service.claimBatch(20, 30_000, []), []);
    assert.equal(
      (await prisma.outboxEvent.findUnique({ where: { eventId: event.eventId } })).attempts,
      0,
    );
  });
});

test("claimBatch recovers an expired processing claim", async () => {
  await withOutboxFixture(async ({ prisma, service, event, eventId }) => {
    await prisma.$transaction((tx) => service.enqueue(tx, event));

    await prisma.outboxEvent.update({
      where: { eventId },
      data: {
        status: "PROCESSING",
        attempts: 1,
        lockedAt: new Date(Date.now() - 60_000),
      },
    });

    const claimed = await service.claimBatch(10, 1_000, [event.type]);

    assert.equal(claimed.length, 1);
    assert.equal(claimed[0].eventId, eventId);
    assert.equal(claimed[0].attempts, 2);
    assert.equal(claimed[0].status, "PROCESSING");
  });
});

test("markProcessed completes an event only for its current active claim", async () => {
  await withOutboxFixture(async ({ prisma, service, event, eventId }) => {
    await prisma.$transaction((tx) => service.enqueue(tx, event));
    const [claimed] = await service.claimBatch(1, 30_000, [event.type]);

    const result = await service.markProcessed(eventId, claimed.lockedAt);

    assert.equal(result.eventId, eventId);
    assert.equal(result.success, true);
    assert.ok(result.processedAt);

    const stored = await prisma.outboxEvent.findUnique({ where: { eventId } });
    assert.equal(stored.status, "PROCESSED");
    assert.equal(stored.lockedAt, null);
    assert.equal(stored.nextAttemptAt, null);
    assert.ok(stored.processedAt);
  });
});

test("markProcessed rejects an outdated claim token", async () => {
  await withOutboxFixture(async ({ prisma, service, event, eventId }) => {
    await prisma.$transaction((tx) => service.enqueue(tx, event));
    const [claimed] = await service.claimBatch(1, 30_000, [event.type]);

    await assert.rejects(
      () => service.markProcessed(eventId, new Date(claimed.lockedAt.getTime() - 1)),
      ConflictException,
    );

    const stored = await prisma.outboxEvent.findUnique({ where: { eventId } });
    assert.equal(stored.status, "PROCESSING");
  });
});

test("markFailedOrRetry schedules a retry and stores a bounded error message", async () => {
  await withOutboxFixture(async ({ prisma, service, event, eventId }) => {
    await prisma.$transaction((tx) => service.enqueue(tx, event));
    const [claimed] = await service.claimBatch(1, 30_000, [event.type]);

    const result = await service.markFailedOrRetry(
      eventId,
      claimed.lockedAt,
      new Error("verification failure"),
      {
        maxAttempts: 3,
        initialDelayMs: 1_000,
        maxDelayMs: 5_000,
        backoffMultiplier: 2,
      },
    );

    assert.equal(result.success, false);
    assert.equal(result.error, "verification failure");

    const stored = await prisma.outboxEvent.findUnique({ where: { eventId } });
    assert.equal(stored.status, "PENDING");
    assert.equal(stored.lockedAt, null);
    assert.equal(stored.lastError, "verification failure");
    assert.ok(stored.nextAttemptAt);
    assert.ok(stored.nextAttemptAt.getTime() > Date.now());
  });
});

test("claimBatch permanently fails an event whose retry budget is exhausted", async () => {
  await withOutboxFixture(async ({ prisma, service, event, eventId }) => {
    await prisma.$transaction((tx) => service.enqueue(tx, event));

    await prisma.outboxEvent.update({
      where: { eventId },
      data: {
        attempts: 5,
        maxAttempts: 5,
        status: "PENDING",
      },
    });

    assert.deepEqual(
      await service.claimBatch(10, 30_000, [event.type]),
      [],
    );

    const stored = await prisma.outboxEvent.findUnique({ where: { eventId } });
    assert.equal(stored.status, "FAILED");
    assert.equal(stored.lockedAt, null);
    assert.equal(stored.nextAttemptAt, null);
    assert.ok(stored.lastError);
  });
});

test("claimBatch allows only one concurrent worker to claim a single event", async () => {
  await withOutboxFixture(async ({ prisma, service, event, eventId }) => {
    await prisma.$transaction((tx) => service.enqueue(tx, event));

    const [first, second] = await Promise.all([
      service.claimBatch(1, 30_000, [event.type]),
      service.claimBatch(1, 30_000, [event.type]),
    ]);

    assert.equal(first.length + second.length, 1);
    assert.equal(
      [...first, ...second][0].eventId,
      eventId,
    );

    const stored = await prisma.outboxEvent.findUnique({ where: { eventId } });
    assert.equal(stored.status, "PROCESSING");
    assert.equal(stored.attempts, 1);
  });
});
