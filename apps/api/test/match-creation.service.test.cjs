
const { test } = require("node:test");
const assert = require("node:assert/strict");

const {
  ForbiddenException,
  BadRequestException,
  ConflictException,
} = require("@nestjs/common");

const {
  MatchCreationService,
} = require("../test-dist/src/games/engine/match-creation.service.js");

function createFixture(overrides = {}) {
  const room = {
    id: "room-001",
    code: "ABCD1234",
    status: "LOBBY",
    gameId: "game-001",
    maxPlayers: 12,
    settings: { rounds: 5 },
    hostPlayerId: "player-001",
    game: {
      id: "game-001",
      key: "test-game",
      enabled: true,
      currentVersion: {
        id: "version-001",
        gameId: "game-001",
        version: "1.0.0",
        configVersion: "1",
        publishedAt: new Date(),
      },
    },
    players: [
      {
        id: "player-001",
        userId: "user-001",
        guestId: null,
        displayName: "Player One",
        isReady: true,
        joinedAt: new Date(),
      },
      {
        id: "player-002",
        userId: null,
        guestId: "guest-001",
        displayName: "Player Two",
        isReady: true,
        joinedAt: new Date(),
      },
    ],
    ...overrides,
  };

  const saved = {
    match: null,
    participants: null,
    command: null,
  };

  const tx = {
    gameRoom: {
      findUnique: async () => room,
    },
    gameMatch: {
      findFirst: async () => null,
      create: async ({ data }) => {
        saved.match = data;

        return {
          id: "match-001",
          status: "CREATED",
          createdAt: new Date(),
        };
      },
    },
    matchParticipant: {
      createMany: async ({ data }) => {
        saved.participants = data;
        return { count: data.length };
      },
    },
    processedCommand: {
      update: async ({ data }) => {
        saved.command = data;
        return data;
      },
    },
  };

  const commandService = {
    execute: async (command, _context, operation) => ({
      commandId: command.commandId,
      status: "COMPLETED",
      duplicate: false,
      result: await operation(tx),
    }),
  };

  const gameModule = {
    manifest: {
      key: "test-game",
      version: "1.0.0",
      configVersion: "1",
      minPlayers: 2,
      maxPlayers: 8,
    },
    validateConfig: async () => ({
      valid: true,
    }),
  };

  const registry = {
    get: () => gameModule,
  };

  const service = new MatchCreationService(
    {},
    commandService,
    registry,
  );

  return {
    service,
    room,
    saved,
    tx,
    gameModule,
  };
}

const accountIdentity = {
  type: "ACCOUNT",
  userId: "user-001",
  guestId: null,
  displayName: "Player One",
};

test("creates a match and its participants", async () => {
  const { service, saved, gameModule, room } = createFixture();

  let receivedSettings;

  gameModule.validateConfig = async (settings) => {
    receivedSettings = settings;
    return { valid: true };
  };

  const result = await service.createFromRoom(
    accountIdentity,
    "abcd1234",
    "command-001",
  );

  assert.equal(result.result.matchId, "match-001");
  assert.equal(result.result.status, "CREATED");
  assert.equal(result.result.participantCount, 2);

  assert.deepEqual(receivedSettings, room.settings);

  assert.equal(saved.match.gameId, "game-001");
  assert.equal(saved.match.gameVersion, "1.0.0");
  assert.equal(saved.participants.length, 2);

  assert.equal(
    saved.participants[0].participantType,
    "ACCOUNT",
  );

  assert.equal(
    saved.participants[1].participantType,
    "GUEST",
  );

  assert.equal(saved.command.matchId, "match-001");
});

test("rejects invalid game configuration without creating a match", async () => {
  const { service, saved, gameModule } = createFixture();

  gameModule.validateConfig = async () => ({
    valid: false,
    reason: "Rounds must be between 1 and 10.",
    code: "INVALID_ROUNDS",
  });

  await assert.rejects(
    () =>
      service.createFromRoom(
        accountIdentity,
        "ABCD1234",
        "command-config-001",
      ),
    (error) => {
      assert.ok(error instanceof BadRequestException);

      const response = error.getResponse();

      assert.equal(response.code, "INVALID_ROUNDS");
      assert.equal(
        response.message,
        "Rounds must be between 1 and 10.",
      );

      return true;
    },
  );

  assert.equal(saved.match, null);
  assert.equal(saved.participants, null);
  assert.equal(saved.command, null);
});

test("rejects non-object game settings", async () => {
  const { service, saved } = createFixture({
    settings: ["invalid"],
  });

  await assert.rejects(
    () =>
      service.createFromRoom(
        accountIdentity,
        "ABCD1234",
        "command-config-002",
      ),
    (error) => error instanceof BadRequestException,
  );

  assert.equal(saved.match, null);
});

test("rejects a participant who is not the room host", async () => {
  const { service } = createFixture();

  const identity = {
    type: "ACCOUNT",
    userId: "another-user",
    guestId: null,
    displayName: "Another User",
  };

  await assert.rejects(
    () =>
      service.createFromRoom(
        identity,
        "ABCD1234",
        "command-002",
      ),
    (error) => error instanceof ForbiddenException,
  );
});

test("rejects match creation when a participant is not ready", async () => {
  const { service, room } = createFixture();

  room.players[1].isReady = false;

  await assert.rejects(
    () =>
      service.createFromRoom(
        accountIdentity,
        "ABCD1234",
        "command-003",
      ),
    (error) => error instanceof BadRequestException,
  );
});

test("rejects a game module with a mismatched version", async () => {
  const { service } = createFixture();

  service.moduleRegistry = {
    get: () => ({
      manifest: {
        key: "test-game",
        version: "2.0.0",
        configVersion: "1",
        minPlayers: 2,
        maxPlayers: 8,
      },
    }),
  };

  await assert.rejects(
    () =>
      service.createFromRoom(
        accountIdentity,
        "ABCD1234",
        "command-004",
      ),
    (error) => error instanceof ConflictException,
  );
});

test("rejects creation when an active match already exists", async () => {
  const { service, tx } = createFixture();

  tx.gameMatch.findFirst = async () => ({
    id: "existing-match",
  });

  await assert.rejects(
    () =>
      service.createFromRoom(
        accountIdentity,
        "ABCD1234",
        "command-005",
      ),
    (error) => error instanceof ConflictException,
  );
});
