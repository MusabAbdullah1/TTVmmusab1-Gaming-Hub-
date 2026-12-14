import assert = require("node:assert/strict");
import { test } from "node:test";

import { createCommandPayloadHash } from "../../../src/games/engine/command-hash.service";
import {
  EngineCommand,
  EngineCommandContext,
  EngineCommandType,
} from "../../../src/games/engine/contracts/command.types";

function hash(
  payload: unknown,
  commandOverrides: Partial<EngineCommand> = {},
  contextOverrides: Partial<EngineCommandContext> = {},
): string {
  const command: EngineCommand<any> = {
    commandId: "hash-test-001",
    type: EngineCommandType.START_MATCH,
    matchId: "match-001",
    payload: payload as any,
    issuedAt: new Date("2026-12-12T00:00:00.000Z"),
    ...commandOverrides,
  };

  const context: EngineCommandContext = {
    actorUserId: "user-001",
    actorGuestId: null,
    isSystemCommand: false,
    ...contextOverrides,
  };

  return createCommandPayloadHash(command, context);
}

test("canonicalizes nested object keys regardless of insertion order", () => {
  assert.equal(
    hash({ settings: { rounds: 5, duration: 60 } }),
    hash({ settings: { duration: 60, rounds: 5 } }),
  );
});

test("preserves array element order", () => {
  assert.notEqual(hash([1, 2, 3]), hash([3, 2, 1]));
});

test("changes hash when command type changes", () => {
  assert.notEqual(
    hash({ value: 1 }),
    hash(
      { value: 1 },
      { type: EngineCommandType.CANCEL_MATCH },
    ),
  );
});

test("changes hash when match ID changes", () => {
  assert.notEqual(
    hash({ value: 1 }),
    hash({ value: 1 }, { matchId: "match-002" }),
  );
});

test("changes hash when actor user ID changes", () => {
  assert.notEqual(
    hash({ value: 1 }),
    hash({ value: 1 }, {}, { actorUserId: "user-002" }),
  );
});

test("changes hash when actor guest ID changes", () => {
  assert.notEqual(
    hash({ value: 1 }),
    hash({ value: 1 }, {}, { actorGuestId: "guest-001" }),
  );
});

test("changes hash when system command context changes", () => {
  assert.notEqual(
    hash({ value: 1 }),
    hash({ value: 1 }, {}, { isSystemCommand: true }),
  );
});

test("does not include command ID or issuedAt in the hash", () => {
  assert.equal(
    hash(
      { value: 1 },
      {
        commandId: "command-a",
        issuedAt: new Date("2026-12-12T00:00:00.000Z"),
      },
    ),
    hash(
      { value: 1 },
      {
        commandId: "command-b",
        issuedAt: new Date("2026-12-13T00:00:00.000Z"),
      },
    ),
  );
});

test("rejects undefined object properties", () => {
  assert.throws(
    () => hash({ value: undefined }),
    TypeError,
  );
});

test("rejects undefined array elements", () => {
  assert.throws(
    () => hash([1, undefined, 3]),
    TypeError,
  );
});

for (const value of [NaN, Infinity, -Infinity]) {
  test(`rejects invalid number ${String(value)}`, () => {
    assert.throws(() => hash({ value }), TypeError);
  });
}

test("rejects non-plain objects", () => {
  for (const value of [
    new Date(),
    new Map(),
    new (class Custom {})(),
  ]) {
    assert.throws(() => hash(value), TypeError);
  }
});

test("rejects unsupported JSON values", () => {
  for (const value of [
    undefined,
    () => undefined,
    Symbol("value"),
    1n,
  ]) {
    assert.throws(() => hash(value), TypeError);
  }
});

test("accepts objects with a null prototype", () => {
  const value = Object.create(null) as Record<string, unknown>;
  value.rounds = 5;

  assert.equal(hash(value), hash({ rounds: 5 }));
});
