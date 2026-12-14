const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} = require("@nestjs/common");

const { withPrisma } = require("../support/prisma.cjs");
const {
  MatchCreationService,
} = require("../../../test-dist/src/games/engine/match-creation.service.js");
const {
  EngineCommandService,
} = require("../../../test-dist/src/games/engine/engine-command.service.js");
const {
  ProcessedCommandService,
} = require("../../../test-dist/src/games/engine/processed-command.service.js");
const {
  OutboxService,
} = require("../../../test-dist/src/games/engine/outbox.service.js");

const accountIdentity = (userId) => ({
  type: "ACCOUNT",
  userId,
  guestId: null,
  displayName: "Verification Account",
});

async function withMatchFixture(callback, options = {}) {
  await withPrisma(async (prisma) => {
    const suffix = randomUUID();
    const gameKey = `verification-match-${suffix}`;
    const gameId = `verification-game-${suffix}`;
    const versionId = `verification-version-${suffix}`;
    const roomId = `verification-room-${suffix}`;
    const roomCode = `V${suffix.replace(/-/g, "").slice(0, 7).toUpperCase()}`;
    const userId = `verification-user-${suffix}`;
    const guestId = `verification-guest-${suffix}`;
    const commandId = `verification-command-${suffix}`;

    let matchId = null;

    try {
      await prisma.game.create({
        data: {
          id: gameId,
          key: gameKey,
          name: "Verification Game",
          enabled: options.gameEnabled ?? true,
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
          displayName: "Verification Account",
        },
      });

      await prisma.guestSession.create({
        data: {
          id: guestId,
          tokenHash: `verification-token-${suffix}`,
          displayName: "Verification Guest",
          expiresAt: new Date(Date.now() + 60 * 60 * 1000),
        },
      });

      await prisma.gameRoom.create({
        data: {
          id: roomId,
          code: roomCode,
          gameId,
          maxPlayers: options.roomCapacity ?? 12,
          settings: options.settings === undefined
            ? { rounds: 5 }
            : options.settings,
        },
      });

      const host = await prisma.roomPlayer.create({
        data: {
          id: `verification-host-${suffix}`,
          roomId,
          userId,
          displayName: "Verification Account",
          isReady: options.hostReady ?? true,
        },
      });

      await prisma.roomPlayer.create({
        data: {
          id: `verification-player-${suffix}`,
          roomId,
          guestId,
          displayName: "Verification Guest",
          isReady: options.guestReady ?? true,
          joinedAt: new Date(Date.now() + 1),
        },
      });

      await prisma.gameRoom.update({
        where: { id: roomId },
        data: { hostPlayerId: host.id },
      });

      if (options.activeMatch) {
        const existing = await prisma.gameMatch.create({
          data: {
            id: `verification-existing-match-${suffix}`,
            gameId,
            roomId,
            gameVersion: "1.0.0",
            configVersion: "1",
            status: options.activeMatch,
          },
        });
        options.existingMatchId = existing.id;
      }

      const gameModule = {
        manifest: {
          key: options.moduleKey ?? gameKey,
          version: options.moduleVersion ?? "1.0.0",
          configVersion: options.moduleConfigVersion ?? "1",
          minPlayers: options.minPlayers ?? 2,
          maxPlayers: options.maxPlayers ?? 8,
        },
        validateConfig: options.validateConfig ?? (async () => ({ valid: true })),
      };

      const registry = {
        get: () => gameModule,
      };

      const processedCommandService = new ProcessedCommandService(prisma);
      const commandService = new EngineCommandService(processedCommandService);
      const outboxService = new OutboxService(prisma);
      const service = new MatchCreationService(
        prisma,
        commandService,
        registry,
        outboxService,
      );

      await callback({
        prisma,
        service,
        gameModule,
        gameId,
        roomId,
        roomCode,
        userId,
        guestId,
        commandId,
        getMatchId: () => matchId,
        setMatchId: (value) => { matchId = value; },
        existingMatchId: options.existingMatchId ?? null,
      });
    } finally {
      await prisma.processedCommand.deleteMany({
        where: { commandId },
      });

      if (matchId) {
        await prisma.outboxEvent.deleteMany({
          where: { matchId },
        });
        await prisma.gameMatch.deleteMany({
          where: { id: matchId },
        });
      }

      if (options.existingMatchId) {
        await prisma.outboxEvent.deleteMany({
          where: { matchId: options.existingMatchId },
        });
        await prisma.gameMatch.deleteMany({
          where: { id: options.existingMatchId },
        });
      }

      await prisma.gameRoom.deleteMany({
        where: { id: roomId },
      });
      await prisma.guestSession.deleteMany({
        where: { id: guestId },
      });
      await prisma.user.deleteMany({
        where: { id: userId },
      });
      await prisma.game.deleteMany({
        where: { id: gameId },
      });
    }
  });
}

test("creates a match, account and guest participants, and MATCH_CREATED outbox event", async () => {
  await withMatchFixture(async (fixture) => {
    const {
      prisma,
      service,
      roomCode,
      commandId,
      userId,
      gameId,
      setMatchId,
    } = fixture;

    const result = await service.createFromRoom(
      accountIdentity(userId),
      roomCode.toLowerCase(),
      commandId,
    );

    const matchId = result.result.matchId;
    setMatchId(matchId);

    assert.equal(result.status, "COMPLETED");
    assert.equal(result.result.status, "CREATED");
    assert.equal(result.result.participantCount, 2);
    assert.equal(result.result.gameKey.startsWith("verification-match-"), true);
    assert.equal(result.result.gameVersion, "1.0.0");
    assert.equal(result.result.configVersion, "1");

    const match = await prisma.gameMatch.findUnique({
      where: { id: matchId },
    });
    assert.ok(match);
    assert.equal(match.gameId, gameId);
    assert.equal(match.aggregateVersion, 1);
    assert.deepEqual(match.config, { rounds: 5 });

    const participants = await prisma.matchParticipant.findMany({
      where: { matchId },
      orderBy: { joinedAt: "asc" },
      select: {
        id: true,
        participantType: true,
        userId: true,
        guestId: true,
        status: true,
      },
    });
    assert.equal(participants.length, 2);
    assert.equal(participants[0].participantType, "ACCOUNT");
    assert.equal(participants[0].userId, userId);
    assert.equal(participants[1].participantType, "GUEST");
    assert.equal(participants[1].guestId, fixture.guestId);
    assert.ok(participants.every((participant) => participant.status === "ACTIVE"));

    const events = await prisma.outboxEvent.findMany({
      where: { matchId },
    });
    assert.equal(events.length, 1);
    assert.equal(events[0].type, "match.created");
    assert.equal(events[0].aggregateVersion, 1);
    assert.equal(events[0].payload.participantCount, 2);
    assert.deepEqual(
      new Set(events[0].payload.participantIds),
      new Set(participants.map((participant) => participant.id)),
    );

    const command = await prisma.processedCommand.findUnique({
      where: { commandId },
    });
    assert.ok(command);
    assert.equal(command.status, "COMPLETED");
    assert.equal(command.matchId, matchId);
  });
});

test("rejects invalid game configuration without creating a match", async () => {
  await withMatchFixture(async ({ prisma, service, roomCode, roomId, userId, commandId }) => {
    await assert.rejects(
      () => service.createFromRoom(accountIdentity(userId), roomCode, commandId),
      (error) => {
        assert.ok(error instanceof BadRequestException);
        assert.equal(error.getResponse().code, "INVALID_ROUNDS");
        assert.equal(error.getResponse().message, "Rounds must be between 1 and 10.");
        return true;
      },
    );

    assert.equal(await prisma.gameMatch.count({ where: { roomId } }), 0);
    assert.equal(await prisma.outboxEvent.count({ where: { matchId: { in: (await prisma.gameMatch.findMany({ where: { roomId }, select: { id: true } })).map((match) => match.id) } } }), 0);
    const command = await prisma.processedCommand.findUnique({ where: { commandId } });
    assert.equal(command.status, "FAILED");
    assert.equal(command.matchId, null);
  }, {
    validateConfig: async () => ({
      valid: false,
      reason: "Rounds must be between 1 and 10.",
      code: "INVALID_ROUNDS",
    }),
  });
});

test("rejects non-object game settings", async () => {
  await withMatchFixture(async ({ prisma, service, roomCode, roomId, userId, commandId }) => {
    await assert.rejects(
      () => service.createFromRoom(accountIdentity(userId), roomCode, commandId),
      (error) => error instanceof BadRequestException,
    );

    assert.equal(await prisma.gameMatch.count({ where: { roomId } }), 0);
  }, { settings: ["invalid"] });
});

test("rejects a participant who is not the room host", async () => {
  await withMatchFixture(async ({ prisma, service, roomCode, roomId, commandId }) => {
    await assert.rejects(
      () => service.createFromRoom(
        accountIdentity("not-the-host"),
        roomCode,
        commandId,
      ),
      (error) => error instanceof ForbiddenException,
    );

    assert.equal(await prisma.gameMatch.count({ where: { roomId } }), 0);
  });
});

test("rejects match creation when a participant is not ready", async () => {
  await withMatchFixture(async ({ prisma, service, roomCode, roomId, userId, commandId }) => {
    await assert.rejects(
      () => service.createFromRoom(accountIdentity(userId), roomCode, commandId),
      (error) => error instanceof BadRequestException,
    );

    assert.equal(await prisma.gameMatch.count({ where: { roomId } }), 0);
  }, { guestReady: false });
});

test("rejects a game module with a mismatched published version", async () => {
  await withMatchFixture(async ({ prisma, service, roomCode, roomId, userId, commandId }) => {
    await assert.rejects(
      () => service.createFromRoom(accountIdentity(userId), roomCode, commandId),
      (error) => error instanceof ConflictException,
    );

    assert.equal(await prisma.gameMatch.count({ where: { roomId } }), 0);
  }, { moduleVersion: "2.0.0" });
});

test("rejects creation when an active match already exists", async () => {
  await withMatchFixture(async ({
    prisma,
    service,
    roomCode,
    userId,
    commandId,
    existingMatchId,
  }) => {
    await assert.rejects(
      () => service.createFromRoom(accountIdentity(userId), roomCode, commandId),
      (error) => error instanceof ConflictException,
    );

    assert.ok(await prisma.gameMatch.findUnique({ where: { id: existingMatchId } }));
    assert.equal(await prisma.gameMatch.count({ where: { roomId: { not: null } } }), 1);
  }, { activeMatch: "IN_PROGRESS" });
});
