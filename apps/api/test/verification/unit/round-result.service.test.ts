import assert = require("node:assert/strict");
import { test } from "node:test";

import { RoundResultService } from "../../../src/games/engine/round-result.service";
import { MatchRoundStatus } from "../../../src/games/engine/contracts";
import { HttpException } from "@nestjs/common";
function expectHttpStatus(status: number) {
  return (error: any) => {
    assert.ok(error instanceof HttpException);
    assert.equal(error.getStatus(), status);
    return true;
  };
}
function createFixture() {
  const participantUpdates: any[] = [];
  const resultCreateManyCalls: any[] = [];
  const roundUpdates: any[] = [];
  const timerCalls: any[] = [];

  const tx = {
    matchParticipant: {
      updateMany: async (args: any) => {
        participantUpdates.push(args);
        return { count: 1 };
      },
    },
    matchRoundResult: {
      createMany: async (args: any) => {
        resultCreateManyCalls.push(args);
        return { count: args.data.length };
      },
    },
    matchRound: {
      updateMany: async (args: any) => {
        roundUpdates.push(args);
        return { count: 1 };
      },
    },
  };

  const timerService = {
    cancelRoundTimersInTransaction: async (...args: any[]) => {
      timerCalls.push(args);
    },
  };

  const service = new RoundResultService(timerService as any);
  const now = new Date("2026-12-15T02:00:00.000Z");

  const round = {
    id: "round-001",
    roundNumber: 1,
    status: MatchRoundStatus.IN_PROGRESS,
    metadata: { existing: true, retained: "value" },
  };

  const participants = [
    { id: "participant-001", finalScore: 100 },
    { id: "participant-002", finalScore: 50 },
  ];

  const proposal: { roundId: string; results: { participantId: string; scoreDelta: number; placement: number | null; metadata?: Record<string, unknown> }[]; metadata?: Record<string, unknown> } = {
    roundId: "round-001",
    results: [
      {
        participantId: "participant-001",
        scoreDelta: 20,
        placement: 1,
        metadata: { accuracy: 90 },
      },
      {
        participantId: "participant-002",
        scoreDelta: -5,
        placement: 2,
      },
    ],
    metadata: { completedBy: "host", existing: false },
  };

  return {
    service,
    tx,
    now,
    round,
    participants,
    proposal,
    participantUpdates,
    resultCreateManyCalls,
    roundUpdates,
    timerCalls,
    timerService,
  };
}

async function complete(
  fixture: ReturnType<typeof createFixture>,
  overrides: {
    matchId?: string;
    round?: any;
    participants?: any[];
    proposal?: any;
    now?: Date;
  } = {},
) {
  return fixture.service.completeInTransaction(
    fixture.tx as any,
    overrides.matchId ?? "match-001",
    overrides.round ?? fixture.round,
    overrides.participants ?? fixture.participants,
    overrides.proposal ?? fixture.proposal,
    Object.prototype.hasOwnProperty.call(overrides, "now") ? overrides.now as Date : fixture.now,
  );
}

test("persists valid results, updates scores, completes the round and cancels timers", async () => {
  const fixture = createFixture();

  const output = await complete(fixture);

  assert.deepEqual(
    fixture.participantUpdates.map((call) => ({
      where: call.where,
      data: call.data,
    })),
    [
      {
        where: {
          id: "participant-001",
          matchId: "match-001",
          finalScore: 100,
        },
        data: { finalScore: 120 },
      },
      {
        where: {
          id: "participant-002",
          matchId: "match-001",
          finalScore: 50,
        },
        data: { finalScore: 45 },
      },
    ],
  );

  assert.equal(fixture.resultCreateManyCalls.length, 1);
  assert.deepEqual(
    fixture.resultCreateManyCalls[0].data.map((result: any) => ({
      participantId: result.participantId,
      scoreDelta: result.scoreDelta,
      placement: result.placement,
      isWinner: result.isWinner,
    })),
    [
      {
        participantId: "participant-001",
        scoreDelta: 20,
        placement: 1,
        isWinner: true,
      },
      {
        participantId: "participant-002",
        scoreDelta: -5,
        placement: 2,
        isWinner: false,
      },
    ],
  );

  assert.equal(fixture.roundUpdates.length, 1);
  assert.equal(
    fixture.roundUpdates[0].data.status,
    MatchRoundStatus.COMPLETED,
  );
  assert.equal(fixture.roundUpdates[0].data.endsAt, null);
  assert.equal(fixture.roundUpdates[0].data.endedAt, fixture.now);

  assert.deepEqual(fixture.roundUpdates[0].data.metadata, {
    existing: false,
    retained: "value",
    completedBy: "host",
  });

  assert.equal(fixture.timerCalls.length, 1);
  assert.deepEqual(fixture.timerCalls[0].slice(1), [
    "match-001",
    "round-001",
    fixture.now,
  ]);

  assert.deepEqual(output.roundEventPayload, {
    roundId: "round-001",
    roundNumber: 1,
    completedAt: fixture.now.toISOString(),
    results: [
      {
        participantId: "participant-001",
        scoreDelta: 20,
        placement: 1,
        isWinner: true,
      },
      {
        participantId: "participant-002",
        scoreDelta: -5,
        placement: 2,
        isWinner: false,
      },
    ],
  });
});

test("marks all participants tied at first placement as winners", async () => {
  const fixture = createFixture();

  fixture.proposal.results = [
    {
      participantId: "participant-001",
      scoreDelta: 0,
      placement: 1,
    },
    {
      participantId: "participant-002",
      scoreDelta: 0,
      placement: 1,
    },
  ];

  await complete(fixture);

  assert.deepEqual(
    fixture.resultCreateManyCalls[0].data.map(
      (result: any) => result.isWinner,
    ),
    [true, true],
  );
});

test("allows null placements and does not derive a winner when no placement exists", async () => {
  const fixture = createFixture();

  fixture.proposal.results = [
    {
      participantId: "participant-001",
      scoreDelta: 1,
      placement: null,
    },
    {
      participantId: "participant-002",
      scoreDelta: 2,
      placement: null,
    },
  ];

  await complete(fixture);

  assert.deepEqual(
    fixture.resultCreateManyCalls[0].data.map(
      (result: any) => result.isWinner,
    ),
    [false, false],
  );
});

test("allows an empty result list while still completing the round and cancelling timers", async () => {
  const fixture = createFixture();
  fixture.proposal.results = [];

  await complete(fixture);

  assert.equal(fixture.participantUpdates.length, 0);
  assert.equal(fixture.resultCreateManyCalls.length, 0);
  assert.equal(fixture.roundUpdates.length, 1);
  assert.equal(fixture.timerCalls.length, 1);
});

test("preserves participant metadata and completion timestamp in persisted results", async () => {
  const fixture = createFixture();

  await complete(fixture);

  const firstResult = fixture.resultCreateManyCalls[0].data[0];
  const secondResult = fixture.resultCreateManyCalls[0].data[1];

  assert.deepEqual(firstResult.metadata, { accuracy: 90 });
  assert.equal(secondResult.metadata, undefined);
  assert.equal(firstResult.completedAt, fixture.now);
  assert.equal(secondResult.completedAt, fixture.now);
});

test("rejects a proposal for a different round", async () => {
  const fixture = createFixture();

  await assert.rejects(
    complete(fixture, {
      proposal: { ...fixture.proposal, roundId: "round-other" },
    }),
    expectHttpStatus(400),
  );

  assert.equal(fixture.participantUpdates.length, 0);
  assert.equal(fixture.timerCalls.length, 0);
});

test("rejects a round that is not in progress", async () => {
  const fixture = createFixture();

  await assert.rejects(
    complete(fixture, {
      round: { ...fixture.round, status: MatchRoundStatus.PENDING },
    }),
    expectHttpStatus(400),
  );

  assert.equal(fixture.participantUpdates.length, 0);
});

test("rejects invalid match identifiers and timestamps", async () => {
  for (const matchId of ["", "   "]) {
    const fixture = createFixture();

    await assert.rejects(
      complete(fixture, { matchId }),
      expectHttpStatus(400),
    );
  }

  for (const now of [
    new Date(Number.NaN),
    null,
    "2026-12-15T02:00:00.000Z",
  ]) {
    const fixture = createFixture();

    await assert.rejects(
      complete(fixture, { now: now as any }),
      expectHttpStatus(400),
    );
  }
});

test("rejects duplicated or invalid match participants", async () => {
  const invalidParticipants = [
    [
      { id: "participant-001", finalScore: 0 },
      { id: "participant-001", finalScore: 0 },
    ],
    [{ id: "", finalScore: 0 }],
    [{ id: "participant-001", finalScore: 1.5 }],
    [{ id: "participant-001", finalScore: 2_147_483_648 }],
    [{ id: "participant-001", finalScore: -2_147_483_649 }],
  ];

  for (const participants of invalidParticipants) {
    const fixture = createFixture();

    await assert.rejects(
      complete(fixture, { participants }),
      expectHttpStatus(400),
    );

    assert.equal(fixture.participantUpdates.length, 0);
  }
});

test("rejects unknown and duplicated participant results", async () => {
  const invalidResults = [
    [
      {
        participantId: "unknown-participant",
        scoreDelta: 1,
        placement: 1,
      },
    ],
    [
      {
        participantId: "participant-001",
        scoreDelta: 1,
        placement: 1,
      },
      {
        participantId: "participant-001",
        scoreDelta: 2,
        placement: 2,
      },
    ],
    [
      {
        participantId: "",
        scoreDelta: 1,
        placement: 1,
      },
    ],
  ];

  for (const results of invalidResults) {
    const fixture = createFixture();

    await assert.rejects(
      complete(fixture, {
        proposal: { ...fixture.proposal, results },
      }),
      expectHttpStatus(400),
    );

    assert.equal(fixture.participantUpdates.length, 0);
  }
});

test("rejects score deltas outside signed 32-bit integer boundaries", async () => {
  for (const scoreDelta of [
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    2_147_483_648,
    -2_147_483_649,
  ]) {
    const fixture = createFixture();

    await assert.rejects(
      complete(fixture, {
        proposal: {
          ...fixture.proposal,
          results: [
            {
              participantId: "participant-001",
              scoreDelta,
              placement: 1,
            },
          ],
        },
      }),
      expectHttpStatus(400),
    );
  }
});

test("accepts score deltas at signed 32-bit boundaries when the final score remains valid", async () => {
  const fixture = createFixture();
  fixture.participants = [
    { id: "participant-001", finalScore: 0 },
  ];
  fixture.proposal.results = [
    {
      participantId: "participant-001",
      scoreDelta: 2_147_483_647,
      placement: 1,
    },
  ];

  await complete(fixture);

  assert.equal(
    fixture.participantUpdates[0].data.finalScore,
    2_147_483_647,
  );
});

test("rejects placements that are not positive safe 32-bit integers", async () => {
  for (const placement of [
    0,
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    2_147_483_648,
    Number.MAX_SAFE_INTEGER,
  ]) {
    const fixture = createFixture();

    await assert.rejects(
      complete(fixture, {
        proposal: {
          ...fixture.proposal,
          results: [
            {
              participantId: "participant-001",
              scoreDelta: 0,
              placement,
            },
          ],
        },
      }),
      expectHttpStatus(400),
    );
  }
});

test("rejects placement gaps instead of accepting non-dense ranking", async () => {
  const fixture = createFixture();
  fixture.proposal.results = [
    {
      participantId: "participant-001",
      scoreDelta: 1,
      placement: 1,
    },
    {
      participantId: "participant-002",
      scoreDelta: 1,
      placement: 3,
    },
  ];

  await assert.rejects(
    complete(fixture),
    expectHttpStatus(400),
  );

  assert.equal(fixture.participantUpdates.length, 0);
});

test("rejects a final score that overflows signed 32-bit range", async () => {
  const fixture = createFixture();
  fixture.participants = [
    { id: "participant-001", finalScore: 2_147_483_647 },
  ];
  fixture.proposal.results = [
    {
      participantId: "participant-001",
      scoreDelta: 1,
      placement: 1,
    },
  ];

  await assert.rejects(
    complete(fixture),
    expectHttpStatus(400),
  );

  assert.equal(fixture.participantUpdates.length, 0);
});

test("rejects a final score that underflows signed 32-bit range", async () => {
  const fixture = createFixture();
  fixture.participants = [
    { id: "participant-001", finalScore: -2_147_483_648 },
  ];
  fixture.proposal.results = [
    {
      participantId: "participant-001",
      scoreDelta: -1,
      placement: 1,
    },
  ];

  await assert.rejects(
    complete(fixture),
    expectHttpStatus(400),
  );

  assert.equal(fixture.participantUpdates.length, 0);
});

test("rejects non-object participant and round metadata", async () => {
  for (const metadata of [null, [], "text", 1]) {
    const fixture = createFixture();

    await assert.rejects(
      complete(fixture, {
        proposal: {
          ...fixture.proposal,
          results: [
            {
              participantId: "participant-001",
              scoreDelta: 1,
              placement: 1,
              metadata,
            },
          ],
        },
      }),
      expectHttpStatus(400),
    );

    assert.equal(fixture.participantUpdates.length, 0);
  }

  const fixture = createFixture();

  await assert.rejects(
    complete(fixture, {
      proposal: { ...fixture.proposal, metadata: [] },
    }),
    expectHttpStatus(400),
  );
});

test("rejects circular metadata and metadata containing BigInt", async () => {
  const circular: Record<string, unknown> = {};
  circular.self = circular;

  for (const metadata of [circular, { value: 1n }]) {
    const fixture = createFixture();

    await assert.rejects(
      complete(fixture, {
        proposal: { ...fixture.proposal, metadata },
      }),
      expectHttpStatus(400),
    );

    assert.equal(fixture.participantUpdates.length, 0);
  }
});

test("throws a conflict when a participant score changed concurrently", async () => {
  const fixture = createFixture();

  fixture.tx.matchParticipant.updateMany = async () => ({ count: 0 });

  await assert.rejects(
    complete(fixture),
    expectHttpStatus(409),
  );

  assert.equal(fixture.resultCreateManyCalls.length, 0);
  assert.equal(fixture.roundUpdates.length, 0);
  assert.equal(fixture.timerCalls.length, 0);
});

test("throws a conflict when the round lifecycle changed concurrently", async () => {
  const fixture = createFixture();

  fixture.tx.matchRound.updateMany = async () => ({ count: 0 });

  await assert.rejects(
    complete(fixture),
    expectHttpStatus(409),
  );

  assert.equal(fixture.participantUpdates.length, 2);
  assert.equal(fixture.resultCreateManyCalls.length, 1);
  assert.equal(fixture.timerCalls.length, 0);
});

test("propagates timer cancellation failure", async () => {
  const fixture = createFixture();

  fixture.timerService.cancelRoundTimersInTransaction = async () => {
    throw new Error("timer cancellation failed");
  };

  await assert.rejects(
    complete(fixture),
    /timer cancellation failed/,
  );
});
