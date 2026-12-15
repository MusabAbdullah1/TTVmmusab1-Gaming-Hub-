const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const { withPrisma } = require("../support/prisma.cjs");

const { ProcessedCommandService } = require("../../../test-dist/src/games/engine/processed-command.service");
const { EngineCommandService } = require("../../../test-dist/src/games/engine/engine-command.service");
const { OutboxService } = require("../../../test-dist/src/games/engine/outbox.service");
const { TimerService } = require("../../../test-dist/src/games/engine/timer.service");
const { StartRoundService } = require("../../../test-dist/src/games/engine/start-round.service");
const { CompleteRoundService } = require("../../../test-dist/src/games/engine/complete-round.service");
const { SkipRoundService } = require("../../../test-dist/src/games/engine/skip-round.service");
const { RoundResultService } = require("../../../test-dist/src/games/engine/round-result.service");
const { MatchEventType } = require("../../../test-dist/src/games/engine/events/event.types");

async function withRoundFixture(callback) {
  await withPrisma(async (prisma) => {
    const suffix = randomUUID();
    const gameId = `verification-round-game-${suffix}`;
    const gameKey = `verification-round-${suffix}`;
    const versionId = `verification-round-version-${suffix}`;
    const roomId = `verification-round-room-${suffix}`;
    const roomCode = `R${suffix.replace(/-/g, "").slice(0, 7).toUpperCase()}`;
    const userId = `verification-round-user-${suffix}`;
    const guestId = `verification-round-guest-${suffix}`;
    const matchId = `verification-round-match-${suffix}`;
    const commandId = `verification-round-command-${suffix}`;
    const completeCommandId = `${commandId}-complete`;
    const skipCommandId = `${commandId}-skip`;
    const hostParticipantId = `verification-round-host-${suffix}`;
    const guestParticipantId = `verification-round-player-${suffix}`;

    try {
      await prisma.game.create({
        data: {
          id: gameId,
          key: gameKey,
          name: "Verification Round Game",
          enabled: true,
        },
      });

      await prisma.gameVersion.create({
        data: {
          id: versionId,
          gameId,
          version: "1.0.0",
          configVersion: "1",
          publishedAt: new Date(),
        },
      });

      await prisma.game.update({
        where: { id: gameId },
        data: { currentVersionId: versionId },
      });

      await prisma.user.create({
        data: {
          id: userId,
          displayName: "Verification Round Host",
        },
      });

      await prisma.guestSession.create({
        data: {
          id: guestId,
          tokenHash: `verification-round-token-${suffix}`,
          displayName: "Verification Round Guest",
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      });

      await prisma.gameRoom.create({
        data: {
          id: roomId,
          code: roomCode,
          gameId,
          maxPlayers: 8,
          settings: { rounds: 3 },
        },
      });

      const hostRoomPlayer = await prisma.roomPlayer.create({
        data: {
          id: `verification-round-room-host-${suffix}`,
          roomId,
          userId,
          displayName: "Verification Round Host",
          isReady: true,
        },
      });

      await prisma.roomPlayer.create({
        data: {
          id: `verification-round-room-guest-${suffix}`,
          roomId,
          guestId,
          displayName: "Verification Round Guest",
          isReady: true,
          joinedAt: new Date(Date.now() + 1),
        },
      });

      await prisma.gameRoom.update({
        where: { id: roomId },
        data: { hostPlayerId: hostRoomPlayer.id },
      });

      await prisma.gameMatch.create({
        data: {
          id: matchId,
          gameId,
          roomId,
          gameVersion: "1.0.0",
          configVersion: "1",
          status: "IN_PROGRESS",
          config: { rounds: 3 },
          gameState: { initialized: true },
          startedAt: new Date(),
        },
      });

      await prisma.matchParticipant.createMany({
        data: [
          {
            id: hostParticipantId,
            matchId,
            userId,
            participantType: "ACCOUNT",
            displayName: "Verification Round Host",
            status: "ACTIVE",
          },
          {
            id: guestParticipantId,
            matchId,
            guestId,
            participantType: "GUEST",
            displayName: "Verification Round Guest",
            status: "ACTIVE",
          },
        ],
      });

      const gameModule = {
        manifest: {
          key: gameKey,
          name: "Verification Round Game",
          version: "1.0.0",
          configVersion: "1",
          minPlayers: 2,
          maxPlayers: 8,
          reconnectExpiryPolicy: "CONTINUE",
          supportedTimers: ["ROUND_TIMER"],
          supportsRecovery: true,
        },
        validateRoundStart: async () => ({ valid: true }),
        createRoundInitialState: async (_context, roundNumber) => ({
          gameState: { activeRound: roundNumber },
          durationMs: 60000,
          metadata: { source: "round-lifecycle-test" },
        }),
        validateRoundCompletion: async () => ({ valid: true }),
        completeRound: async (_context, roundId) => ({
          gameState: { activeRound: 1, completed: true },
          roundResult: {
            roundId,
            results: [
              { participantId: hostParticipantId, scoreDelta: 25, placement: 1 },
              { participantId: guestParticipantId, scoreDelta: 10, placement: 2 },
            ],
            metadata: { source: "round-lifecycle-test" },
          },
        }),
        validateRoundSkip: async () => ({ valid: true }),
        handleRoundSkip: async () => ({
          gameState: { activeRound: 1, skipped: true },
          metadata: { skippedBy: "host", source: "round-lifecycle-test" },
        }),
      };

      const registry = {
        get: (key, version) => {
          if (key !== gameKey || version !== "1.0.0") {
            throw new Error("Unexpected GameModule lookup.");
          }
          return gameModule;
        },
      };

      const processedCommandService = new ProcessedCommandService(prisma);
      const commandService = new EngineCommandService(processedCommandService);
      const outboxService = new OutboxService(prisma);
      const timerService = new TimerService(prisma, registry);
      const service = new StartRoundService(
        commandService,
        registry,
        timerService,
        outboxService,
      );
      const roundResultService = new RoundResultService(timerService);
      const completeService = new CompleteRoundService(commandService, registry, roundResultService, outboxService);
      const skipService = new SkipRoundService(commandService, registry, timerService, outboxService);

      await callback({
        prisma,
        service,
        completeService,
        skipService,
        matchId,
        commandId,
        completeCommandId,
        skipCommandId,
        userId,
        hostParticipantId,
        guestParticipantId,
      });
    } finally {
      await prisma.matchTimerEvent.deleteMany({
        where: { matchId },
      });

      await prisma.matchTimer.deleteMany({
        where: { matchId },
      });

      await prisma.matchRoundResult.deleteMany({
        where: { matchId },
      });

      await prisma.matchRound.deleteMany({
        where: { matchId },
      });

      await prisma.outboxEvent.deleteMany({
        where: { matchId },
      });

      await prisma.processedCommand.deleteMany({
        where: { commandId: { in: [commandId, completeCommandId, skipCommandId] } },
      });

      await prisma.gameMatch.deleteMany({
        where: { id: matchId },
      });

      await prisma.roomPlayer.deleteMany({
        where: { roomId },
      });

      await prisma.gameRoom.deleteMany({
        where: { id: roomId },
      });

      await prisma.guestSession.deleteMany({
        where: { id: guestId },
      });

      await prisma.user.deleteMany({
        where: { id: userId },
      });

      await prisma.game.updateMany({
        where: { id: gameId },
        data: { currentVersionId: null },
      });

      await prisma.gameVersion.deleteMany({
        where: { id: versionId },
      });

      await prisma.game.deleteMany({
        where: { id: gameId },
      });
    }
  });
}

test("StartRound creates a round, timer, outbox event, and completed command", async () => {
  await withRoundFixture(async (fixture) => {
    const {
      prisma,
      service,
      matchId,
      commandId,
      userId,
    } = fixture;

    const execution = await service.start(
      {
        type: "ACCOUNT",
        userId,
        guestId: null,
        displayName: "Verification Round Host",
      },
      matchId,
      commandId,
    );

    assert.equal(execution.status, "COMPLETED");
    assert.equal(execution.duplicate, false);
    assert.ok(execution.result);

    const result = execution.result;

    assert.equal(result.matchId, matchId);
    assert.equal(result.roundNumber, 1);
    assert.equal(result.status, "IN_PROGRESS");
    assert.equal(result.aggregateVersion, 1);
    assert.ok(result.roundId);
    assert.ok(result.timerId);
    assert.ok(result.startedAt instanceof Date || typeof result.startedAt === "string");
    assert.ok(result.endsAt instanceof Date || typeof result.endsAt === "string");

    const match = await prisma.gameMatch.findUniqueOrThrow({
      where: { id: matchId },
    });

    assert.equal(match.aggregateVersion, 1);
    assert.deepEqual(match.gameState, { activeRound: 1 });

    const round = await prisma.matchRound.findUniqueOrThrow({
      where: { id: result.roundId },
    });

    assert.equal(round.matchId, matchId);
    assert.equal(round.roundNumber, 1);
    assert.equal(round.status, "IN_PROGRESS");
    assert.deepEqual(round.metadata, { source: "round-lifecycle-test" });

    const timer = await prisma.matchTimer.findUniqueOrThrow({
      where: { timerId: result.timerId },
    });

    assert.equal(timer.matchId, matchId);
    assert.equal(timer.roundId, result.roundId);
    assert.equal(timer.type, "ROUND_TIMER");
    assert.equal(timer.status, "RUNNING");
    assert.equal(timer.durationMs, 60000);

    const timerEvent = await prisma.matchTimerEvent.findFirst({
      where: {
        matchId,
        timerId: result.timerId,
        eventType: "STARTED",
      },
    });

    assert.ok(timerEvent);

    const outboxEvent = await prisma.outboxEvent.findFirst({
      where: {
        matchId,
        type: MatchEventType.ROUND_STARTED,
      },
    });

    assert.ok(outboxEvent);
    assert.equal(outboxEvent.status, "PENDING");
    assert.equal(outboxEvent.payload.roundId, result.roundId);

    const processedCommand = await prisma.processedCommand.findUniqueOrThrow({
      where: { commandId },
    });

    assert.equal(processedCommand.status, "COMPLETED");
    assert.equal(processedCommand.matchId, matchId);
  });
});

test("CompleteRound persists participant results, cancels timers, and is idempotent", async () => {
  await withRoundFixture(async (fixture) => {
    const {
      prisma,
      service,
      completeService,
      matchId,
      commandId,
      completeCommandId,
      userId,
      hostParticipantId,
      guestParticipantId,
    } = fixture;

    const identity = {
      type: "ACCOUNT",
      userId,
      guestId: null,
      displayName: "Verification Round Host",
    };

    const started = await service.start(identity, matchId, commandId);
    assert.equal(started.status, "COMPLETED");
    assert.equal(started.duplicate, false);

    const roundId = started.result.roundId;
    const timerId = started.result.timerId;

    const execution = await completeService.complete(
      identity,
      matchId,
      roundId,
      completeCommandId,
    );

    assert.equal(execution.status, "COMPLETED");
    assert.equal(execution.duplicate, false);
    assert.ok(execution.result);
    assert.equal(execution.result.status, "COMPLETED");
    assert.equal(execution.result.aggregateVersion, 2);

    const round = await prisma.matchRound.findUniqueOrThrow({
      where: { id: roundId },
    });
    assert.equal(round.status, "COMPLETED");
    assert.ok(round.endedAt);
    assert.equal(round.endsAt, null);

    const results = await prisma.matchRoundResult.findMany({
      where: { roundId },
      orderBy: { placement: "asc" },
    });
    assert.equal(results.length, 2);
    assert.equal(results[0].participantId, hostParticipantId);
    assert.equal(results[0].scoreDelta, 25);
    assert.equal(results[0].placement, 1);
    assert.equal(results[0].isWinner, true);
    assert.equal(results[1].participantId, guestParticipantId);
    assert.equal(results[1].scoreDelta, 10);
    assert.equal(results[1].placement, 2);
    assert.equal(results[1].isWinner, false);

    const participants = await prisma.matchParticipant.findMany({
      where: { matchId },
    });
    const host = participants.find((item) => item.id === hostParticipantId);
    const guest = participants.find((item) => item.id === guestParticipantId);
    assert.equal(host.finalScore, 25);
    assert.equal(guest.finalScore, 10);

    const match = await prisma.gameMatch.findUniqueOrThrow({
      where: { id: matchId },
    });
    assert.equal(match.aggregateVersion, 2);
    assert.deepEqual(match.gameState, { activeRound: 1, completed: true });

    const timer = await prisma.matchTimer.findUniqueOrThrow({
      where: { timerId },
    });
    assert.equal(timer.status, "CANCELLED");

    const cancelledTimerEvent = await prisma.matchTimerEvent.findFirst({
      where: { matchId, timerId, eventType: "CANCELLED" },
    });
    assert.ok(cancelledTimerEvent);

    const outboxEvent = await prisma.outboxEvent.findFirst({
      where: { matchId, type: MatchEventType.ROUND_ENDED },
    });
    assert.ok(outboxEvent);
    assert.equal(outboxEvent.status, "PENDING");
    assert.equal(outboxEvent.payload.roundId, roundId);

    const processedCommand = await prisma.processedCommand.findUniqueOrThrow({
      where: { commandId: completeCommandId },
    });
    assert.equal(processedCommand.status, "COMPLETED");

    const duplicate = await completeService.complete(
      identity,
      matchId,
      roundId,
      completeCommandId,
    );
    assert.equal(duplicate.status, "COMPLETED");
    assert.equal(duplicate.duplicate, true);
    assert.deepEqual(duplicate.result, execution.result);

    assert.equal(
      await prisma.matchRoundResult.count({ where: { roundId } }),
      2,
    );
    assert.equal(
      await prisma.outboxEvent.count({
        where: { matchId, type: MatchEventType.ROUND_ENDED },
      }),
      1,
    );
  });
});
test("SkipRound skips the active round, cancels timers, and is idempotent", async () => {
  await withRoundFixture(async (fixture) => {
    const {
      prisma,
      service,
      skipService,
      matchId,
      commandId,
      skipCommandId,
      userId,
    } = fixture;

    const identity = {
      type: "ACCOUNT",
      userId,
      guestId: null,
      displayName: "Verification Round Host",
    };

    const started = await service.start(identity, matchId, commandId);
    assert.equal(started.status, "COMPLETED");
    assert.equal(started.duplicate, false);

    const { roundId, timerId } = started.result;
    const execution = await skipService.skip(
      identity,
      matchId,
      roundId,
      skipCommandId,
    );

    assert.equal(execution.status, "COMPLETED");
    assert.equal(execution.duplicate, false);
    assert.equal(execution.result.matchId, matchId);
    assert.equal(execution.result.roundId, roundId);
    assert.equal(execution.result.roundNumber, 1);
    assert.equal(execution.result.status, "SKIPPED");
    assert.equal(execution.result.aggregateVersion, 2);
    assert.equal(typeof execution.result.skippedAt, "string");

    const round = await prisma.matchRound.findUniqueOrThrow({
      where: { id: roundId },
    });
    assert.equal(round.status, "SKIPPED");
    assert.ok(round.endedAt);
    assert.equal(round.endsAt, null);
    assert.deepEqual(round.metadata, {
      source: "round-lifecycle-test",
      skippedBy: "host",
    });

    const match = await prisma.gameMatch.findUniqueOrThrow({
      where: { id: matchId },
    });
    assert.equal(match.aggregateVersion, 2);
    assert.deepEqual(match.gameState, { activeRound: 1, skipped: true });

    const timer = await prisma.matchTimer.findUniqueOrThrow({
      where: { timerId },
    });
    assert.equal(timer.status, "CANCELLED");

    const cancelledTimerEvent = await prisma.matchTimerEvent.findFirst({
      where: { matchId, timerId, eventType: "CANCELLED" },
    });
    assert.ok(cancelledTimerEvent);

    const outboxEvent = await prisma.outboxEvent.findFirst({
      where: { matchId, type: MatchEventType.ROUND_SKIPPED },
    });
    assert.ok(outboxEvent);
    assert.equal(outboxEvent.status, "PENDING");
    assert.equal(outboxEvent.aggregateVersion, 2);
    assert.equal(outboxEvent.payload.roundId, roundId);
    assert.equal(outboxEvent.payload.roundNumber, 1);
    assert.deepEqual(outboxEvent.payload.metadata, {
      source: "round-lifecycle-test",
      skippedBy: "host",
    });

    const processedCommand = await prisma.processedCommand.findUniqueOrThrow({
      where: { commandId: skipCommandId },
    });
    assert.equal(processedCommand.status, "COMPLETED");
    assert.equal(processedCommand.matchId, matchId);

    const duplicate = await skipService.skip(
      identity,
      matchId,
      roundId,
      skipCommandId,
    );
    assert.equal(duplicate.status, "COMPLETED");
    assert.equal(duplicate.duplicate, true);
    assert.deepEqual(duplicate.result, execution.result);

    assert.equal(
      await prisma.outboxEvent.count({
        where: { matchId, type: MatchEventType.ROUND_SKIPPED },
      }),
      1,
    );
  });
});
