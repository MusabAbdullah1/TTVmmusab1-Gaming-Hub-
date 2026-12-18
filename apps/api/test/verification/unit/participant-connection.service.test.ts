import assert = require("node:assert/strict");
import { test } from "node:test";


import { ParticipantConnectionService } from "../../../src/games/engine/participant-connection.service";
import {
  EngineCommandType,
  MatchStatus,
  ParticipantStatus,
  ParticipantType,
  TimerType,
} from "../../../src/games/engine/contracts";
import { MatchEventType } from "../../../src/games/engine/events/event.types";
import { HttpException } from "@nestjs/common";
function expectHttpStatus(status: number) {
  return (error: any) => {
    assert.ok(error instanceof HttpException);
    assert.equal(error.getStatus(), status);
    return true;
  };
}
function createFixture(overrides: {
  match?: any;
  participant?: any;
  manifest?: any;
  gameModule?: any;
  matchUpdateCount?: number;
  participantUpdateCount?: number;
} = {}) {
  const now = new Date();
  const participant = {
    id: "participant-001",
    matchId: "match-001",
    participantType: ParticipantType.ACCOUNT,
    userId: "user-001",
    guestId: null,
    status: ParticipantStatus.ACTIVE,
    disconnectedAt: null,
    reconnectExpiresAt: null,
    joinedAt: new Date("2026-12-15T01:00:00.000Z"),
    ...overrides.participant,
  };

  const manifest = {
    key: "test-game",
    version: "1.0.0",
    configVersion: "1",
    reconnectGracePeriodMs: 30_000,
    reconnectExpiryPolicy: "CONTINUE",
    supportedTimers: [TimerType.RECONNECT_TIMER],
    ...overrides.manifest,
  };

  const gameModule = {
    manifest,
    onParticipantDisconnected: async () => ({
      gameState: { connection: "disconnected" },
    }),
    onParticipantReconnected: async () => ({
      gameState: { connection: "reconnected" },
    }),
    ...overrides.gameModule,
  };

  const match = {
    id: "match-001",
    status: MatchStatus.IN_PROGRESS,
    aggregateVersion: 5,
    gameVersion: "1.0.0",
    configVersion: "1",
    config: {},
    gameState: { connection: "connected" },
    game: {
      key: "test-game",
      enabled: true,
    },
    participants: [participant],
    rounds: [],
    ...overrides.match,
  };

  const calls = {
    commands: [] as any[],
    queries: [] as any[],
    matchUpdates: [] as any[],
    participantUpdates: [] as any[],
    timerStarts: [] as any[],
    timerCancels: [] as any[],
    outbox: [] as any[],
    processedCommands: [] as any[],
    moduleDisconnects: [] as any[],
    moduleReconnects: [] as any[],
  };

  const tx = {
    $queryRaw: async (...args: any[]) => {
      calls.queries.push(args);
      return [];
    },
    gameMatch: {
      findUnique: async (args: any) => {
        calls.queries.push(args);
        return match;
      },
      updateMany: async (args: any) => {
        calls.matchUpdates.push(args);
        return { count: overrides.matchUpdateCount ?? 1 };
      },
    },
    matchParticipant: {
      updateMany: async (args: any) => {
        calls.participantUpdates.push(args);
        return { count: overrides.participantUpdateCount ?? 1 };
      },
    },
    processedCommand: {
      update: async (args: any) => {
        calls.processedCommands.push(args);
        return {};
      },
    },
  };

  const commandService = {
    execute: async (command: any, context: any, operation: any) => {
      calls.commands.push({ command, context });
      return {
        commandId: command.commandId,
        status: "COMPLETED",
        duplicate: false,
        result: await operation(tx),
      };
    },
  };

  const moduleRegistry = {
    get: (key: string, version: string) => {
      assert.equal(key, "test-game");
      assert.equal(version, "1.0.0");
      return gameModule;
    },
  };

  const outboxService = {
    enqueue: async (_tx: any, event: any) => {
      calls.outbox.push(event);
    },
  };

  const timerService = {
    startInTransaction: async (...args: any[]) => {
      calls.timerStarts.push(args);
    },
    cancelReconnectTimersInTransaction: async (...args: any[]) => {
      calls.timerCancels.push(args);
    },
  };

  if (!overrides.gameModule?.onParticipantDisconnected) {
    gameModule.onParticipantDisconnected = async (...args: any[]) => {
      calls.moduleDisconnects.push(args);
      return { gameState: { connection: "disconnected" } };
    };
  }

  if (!overrides.gameModule?.onParticipantReconnected) {
    gameModule.onParticipantReconnected = async (...args: any[]) => {
      calls.moduleReconnects.push(args);
      return { gameState: { connection: "reconnected" } };
    };
  }

  const service = new ParticipantConnectionService(
    commandService as any,
    moduleRegistry as any,
    outboxService as any,
    timerService as any,
  );

  return {
    service,
    calls,
    match,
    participant,
    manifest,
    gameModule,
    tx,
    identity: { type: "ACCOUNT", userId: "user-001" } as any,
    now,
  };
}

test("disconnect updates participant and match, starts reconnect timer and enqueues event", async () => {
  const fixture = createFixture();

  const result = await fixture.service.disconnect(
    fixture.identity,
    "match-001",
    "participant-001",
    "command-disconnect-001",
  );

  assert.equal(result.result?.matchId, "match-001");
  assert.equal(result.result?.participantId, "participant-001");
  assert.equal(result.result?.status, ParticipantStatus.DISCONNECTED);
  assert.equal(result.result?.aggregateVersion, 6);
  assert.ok(result.result?.disconnectedAt);
  assert.ok(result.result?.reconnectExpiresAt);

  assert.equal(fixture.calls.commands.length, 1);
  assert.equal(
    fixture.calls.commands[0].command.type,
    EngineCommandType.DISCONNECT_PARTICIPANT,
  );
  assert.deepEqual(fixture.calls.commands[0].context, {
    actorUserId: "user-001",
    actorGuestId: null,
    isSystemCommand: false,
  });

  assert.equal(fixture.calls.matchUpdates.length, 1);
  assert.deepEqual(fixture.calls.matchUpdates[0].where, {
    id: "match-001",
    status: MatchStatus.IN_PROGRESS,
    aggregateVersion: 5,
  });
  assert.equal(fixture.calls.matchUpdates[0].data.aggregateVersion.increment, 1);
  assert.deepEqual(fixture.calls.matchUpdates[0].data.gameState, {
    connection: "disconnected",
  });

  assert.equal(fixture.calls.participantUpdates.length, 1);
  assert.deepEqual(fixture.calls.participantUpdates[0].where, {
    id: "participant-001",
    matchId: "match-001",
    status: ParticipantStatus.ACTIVE,
  });
  assert.equal(
    fixture.calls.participantUpdates[0].data.status,
    ParticipantStatus.DISCONNECTED,
  );

  assert.equal(fixture.calls.timerStarts.length, 1);
  assert.equal(fixture.calls.timerStarts[0][1].type, TimerType.RECONNECT_TIMER);
  assert.equal(fixture.calls.timerStarts[0][1].durationMs, 30_000);

  assert.equal(fixture.calls.timerCancels.length, 0);
  assert.equal(fixture.calls.outbox.length, 1);
  assert.equal(
    fixture.calls.outbox[0].type,
    MatchEventType.PARTICIPANT_DISCONNECTED,
  );
  assert.equal(fixture.calls.outbox[0].aggregateVersion, 6);
  assert.equal(fixture.calls.processedCommands.length, 1);
});

test("disconnect uses the default reconnect grace period when omitted", async () => {
  const fixture = createFixture({
    manifest: { reconnectGracePeriodMs: undefined },
  });

  await fixture.service.disconnect(
    fixture.identity,
    "match-001",
    "participant-001",
    "command-default-grace",
  );

  assert.equal(fixture.calls.timerStarts[0][1].durationMs, 60_000);
});

test("reconnect restores participant, cancels reconnect timers and enqueues event", async () => {
  const expiresAt = new Date(Date.now() + 60_000);
  const fixture = createFixture({
    participant: {
      status: ParticipantStatus.DISCONNECTED,
      disconnectedAt: new Date(Date.now() - 5_000),
      reconnectExpiresAt: expiresAt,
    },
  });

  const result = await fixture.service.reconnect(
    fixture.identity,
    "match-001",
    "participant-001",
    "command-reconnect-001",
  );

  assert.equal(result.result?.status, ParticipantStatus.ACTIVE);
  assert.equal(result.result?.aggregateVersion, 6);
  assert.equal(result.result?.disconnectedAt, null);
  assert.equal(result.result?.reconnectExpiresAt, null);

  assert.equal(
    fixture.calls.commands[0].command.type,
    EngineCommandType.RECONNECT_PARTICIPANT,
  );
  assert.equal(
    fixture.calls.participantUpdates[0].where.reconnectExpiresAt.gt instanceof Date,
    true,
  );
  assert.equal(
    fixture.calls.participantUpdates[0].data.status,
    ParticipantStatus.ACTIVE,
  );
  assert.equal(fixture.calls.participantUpdates[0].data.disconnectedAt, null);
  assert.equal(fixture.calls.participantUpdates[0].data.reconnectExpiresAt, null);

  assert.equal(fixture.calls.timerStarts.length, 0);
  assert.equal(fixture.calls.timerCancels.length, 1);
  assert.equal(fixture.calls.outbox.length, 1);
  assert.equal(
    fixture.calls.outbox[0].type,
    MatchEventType.PARTICIPANT_RECONNECTED,
  );
  assert.equal(fixture.calls.processedCommands.length, 1);
});

test("guest disconnect records guest actor context", async () => {
  const fixture = createFixture({
    participant: {
      participantType: ParticipantType.GUEST,
      userId: null,
      guestId: "guest-001",
    },
  });

  await fixture.service.disconnect(
    { type: "GUEST", guestId: "guest-001" } as any,
    "match-001",
    "participant-001",
    "command-guest-disconnect",
  );

  assert.deepEqual(fixture.calls.commands[0].context, {
    actorUserId: null,
    actorGuestId: "guest-001",
    isSystemCommand: false,
  });
});

test("rejects blank match, participant and command IDs before execution", async () => {
  const fixture = createFixture();

  await assert.rejects(
    fixture.service.disconnect(fixture.identity, " ", "participant-001", "cmd"),
    expectHttpStatus(400),
  );
  await assert.rejects(
    fixture.service.disconnect(fixture.identity, "match-001", " ", "cmd"),
    expectHttpStatus(400),
  );
  await assert.rejects(
    fixture.service.disconnect(fixture.identity, "match-001", "participant-001", " "),
    expectHttpStatus(400),
  );

  assert.equal(fixture.calls.commands.length, 0);
});

test("rejects when match does not exist", async () => {
  const fixture = createFixture();
  fixture.tx.gameMatch.findUnique = async () => null;

  await assert.rejects(
    fixture.service.disconnect(fixture.identity, "match-001", "participant-001", "cmd"),
    expectHttpStatus(404),
  );
});

test("rejects connection changes when match is not in progress", async () => {
  const fixture = createFixture({
    match: { status: MatchStatus.COMPLETED },
  });

  await assert.rejects(
    fixture.service.disconnect(fixture.identity, "match-001", "participant-001", "cmd"),
    expectHttpStatus(409),
  );
});

test("rejects participant that does not belong to the match", async () => {
  const fixture = createFixture();

  await assert.rejects(
    fixture.service.disconnect(fixture.identity, "match-001", "unknown-participant", "cmd"),
    expectHttpStatus(404),
  );
});

test("rejects account attempting to change another participant connection", async () => {
  const fixture = createFixture();

  await assert.rejects(
    fixture.service.disconnect(
      { type: "ACCOUNT", userId: "another-user" } as any,
      "match-001",
      "participant-001",
      "cmd",
    ),
    expectHttpStatus(403),
  );
});

test("rejects guest attempting to change an account participant connection", async () => {
  const fixture = createFixture();

  await assert.rejects(
    fixture.service.disconnect(
      { type: "GUEST", guestId: "guest-001" } as any,
      "match-001",
      "participant-001",
      "cmd",
    ),
    expectHttpStatus(403),
  );
});

test("rejects disconnect when participant is not active", async () => {
  const fixture = createFixture({
    participant: { status: ParticipantStatus.DISCONNECTED },
  });

  await assert.rejects(
    fixture.service.disconnect(fixture.identity, "match-001", "participant-001", "cmd"),
    expectHttpStatus(409),
  );
});

test("rejects reconnect when participant is not disconnected", async () => {
  const fixture = createFixture();

  await assert.rejects(
    fixture.service.reconnect(fixture.identity, "match-001", "participant-001", "cmd"),
    expectHttpStatus(409),
  );
});

test("rejects connection changes when game is disabled", async () => {
  const fixture = createFixture({
    match: { game: { key: "test-game", enabled: false } },
  });

  await assert.rejects(
    fixture.service.disconnect(fixture.identity, "match-001", "participant-001", "cmd"),
    expectHttpStatus(409),
  );
});

test("rejects a game module whose version does not match the match snapshot", async () => {
  const fixture = createFixture({
    manifest: { configVersion: "different" },
  });

  await assert.rejects(
    fixture.service.disconnect(fixture.identity, "match-001", "participant-001", "cmd"),
    expectHttpStatus(409),
  );
});

test("rejects non-object match configuration", async () => {
  const fixture = createFixture({
    match: { config: [] },
  });

  await assert.rejects(
    fixture.service.disconnect(fixture.identity, "match-001", "participant-001", "cmd"),
    expectHttpStatus(400),
  );
});

test("rejects invalid reconnect grace period", async () => {
  for (const gracePeriod of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    const fixture = createFixture({
      manifest: { reconnectGracePeriodMs: gracePeriod },
    });

    await assert.rejects(
      fixture.service.disconnect(
        fixture.identity,
        "match-001",
        "participant-001",
        `cmd-invalid-grace-${String(gracePeriod)}`,
      ),
      expectHttpStatus(409),
    );
  }
});

test("rejects reconnect when grace period is missing or expired", async () => {
  const missing = createFixture({
    participant: {
      status: ParticipantStatus.DISCONNECTED,
      reconnectExpiresAt: null,
    },
  });

  await assert.rejects(
    missing.service.reconnect(missing.identity, "match-001", "participant-001", "cmd-no-expiry"),
    expectHttpStatus(409),
  );

  const expired = createFixture({
    participant: {
      status: ParticipantStatus.DISCONNECTED,
      reconnectExpiresAt: new Date(Date.now() - 1),
    },
  });

  await assert.rejects(
    expired.service.reconnect(expired.identity, "match-001", "participant-001", "cmd-expired"),
    expectHttpStatus(409),
  );
});

test("rejects concurrent match update and does not continue participant update", async () => {
  const fixture = createFixture({ matchUpdateCount: 0 });

  await assert.rejects(
    fixture.service.disconnect(fixture.identity, "match-001", "participant-001", "cmd-match-race"),
    expectHttpStatus(409),
  );

  assert.equal(fixture.calls.participantUpdates.length, 0);
  assert.equal(fixture.calls.timerStarts.length, 0);
  assert.equal(fixture.calls.outbox.length, 0);
});

test("rejects concurrent participant update and does not start timer or enqueue event", async () => {
  const fixture = createFixture({ participantUpdateCount: 0 });

  await assert.rejects(
    fixture.service.disconnect(fixture.identity, "match-001", "participant-001", "cmd-participant-race"),
    expectHttpStatus(409),
  );

  assert.equal(fixture.calls.timerStarts.length, 0);
  assert.equal(fixture.calls.outbox.length, 0);
});

test("rejects non-serializable game module state", async () => {
  const circular: any = {};
  circular.self = circular;

  const fixture = createFixture({
    gameModule: {
      onParticipantDisconnected: async () => ({ gameState: circular }),
    },
  });

  await assert.rejects(
    fixture.service.disconnect(fixture.identity, "match-001", "participant-001", "cmd-circular-state"),
    expectHttpStatus(400),
  );

  assert.equal(fixture.calls.matchUpdates.length, 0);
  assert.equal(fixture.calls.outbox.length, 0);
});

test("rejects undefined game module state", async () => {
  const fixture = createFixture({
    gameModule: {
      onParticipantDisconnected: async () => ({}),
    },
  });

  await assert.rejects(
    fixture.service.disconnect(fixture.identity, "match-001", "participant-001", "cmd-undefined-state"),
    expectHttpStatus(400),
  );

  assert.equal(fixture.calls.matchUpdates.length, 0);
});

test("propagates game module callback failure without persisting changes", async () => {
  const fixture = createFixture({
    gameModule: {
      onParticipantDisconnected: async () => {
        throw new Error("module callback failed");
      },
    },
  });

  await assert.rejects(
    fixture.service.disconnect(fixture.identity, "match-001", "participant-001", "cmd-module-failure"),
    /module callback failed/,
  );

  assert.equal(fixture.calls.matchUpdates.length, 0);
  assert.equal(fixture.calls.participantUpdates.length, 0);
  assert.equal(fixture.calls.outbox.length, 0);
});

test("uses the reconnect expiry boundary as exclusive", async () => {
  const fixture = createFixture({
    participant: {
      status: ParticipantStatus.DISCONNECTED,
      reconnectExpiresAt: new Date(0),
    },
  });

  await assert.rejects(
    fixture.service.reconnect(fixture.identity, "match-001", "participant-001", "cmd-expiry-boundary"),
    expectHttpStatus(409),
  );
});
