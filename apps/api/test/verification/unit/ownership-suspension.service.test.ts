import assert = require("node:assert/strict");
import { test } from "node:test";
import { OwnershipService } from "../../../src/ownership/services/ownership.service";

const NOW = new Date("2026-12-17T14:00:00.000Z");

function createHarness(failSessionRevocation = false) {
  const initialSessions = [
    { id: "session-1", userId: "target-user", revokedAt: null },
    { id: "session-2", userId: "target-user", revokedAt: null },
    {
      id: "session-3",
      userId: "target-user",
      revokedAt: new Date("2026-12-16T10:00:00.000Z"),
    },
    { id: "session-4", userId: "another-user", revokedAt: null },
  ];

  const state = {
    sessions: initialSessions.map((session) => ({ ...session })),
    ownerStatus: "ACTIVE",
    suspendedAt: null as Date | null,
  };

  let sessionUpdateArgs: any = null;

  const prisma = {
    $transaction: async (callback: (tx: any) => Promise<any>) => {
      const staged = {
        sessions: state.sessions.map((session) => ({ ...session })),
        ownerStatus: state.ownerStatus,
        suspendedAt: state.suspendedAt,
      };

      const tx = {
        $queryRaw: async (query: TemplateStringsArray) => {
          if (query.join("").includes("FOR UPDATE")) {
            return [{ id: "platform" }];
          }
          return [{ now: NOW }];
        },

        platformOwnership: {
          findUnique: async () => ({
            activeProcessType: "NONE",
            backupOwnerId: null,
            primaryOwner: {
              userId: "primary-user",
              type: "PRIMARY_OWNER",
              status: "ACTIVE",
            },
          }),
        },

        platformOwner: {
          findUnique: async () => ({
            id: "owner-1",
            userId: "target-user",
            type: "OWNER",
            status: staged.ownerStatus,
          }),

          update: async (args: any) => {
            staged.ownerStatus = args.data.status;
            staged.suspendedAt = args.data.suspendedAt;

            return {
              id: "owner-1",
              userId: "target-user",
              type: "OWNER",
              status: staged.ownerStatus,
              suspendedAt: staged.suspendedAt,
              user: {
                id: "target-user",
                displayName: "Test User",
                username: "test-user",
              },
            };
          },
        },

        authSession: {
          updateMany: async (args: any) => {
            sessionUpdateArgs = args;

            if (failSessionRevocation) {
              throw new Error("Session revocation failed");
            }

            let count = 0;

            for (const session of staged.sessions) {
              if (
                session.userId === args.where.userId &&
                session.revokedAt === args.where.revokedAt
              ) {
                session.revokedAt = args.data.revokedAt;
                count++;
              }
            }

            return { count };
          },
        },

        ownershipHistory: {
          create: async () => ({}),
        },

        auditLog: {
          create: async () => ({}),
        },
      };

      const result = await callback(tx);

      state.sessions = staged.sessions;
      state.ownerStatus = staged.ownerStatus;
      state.suspendedAt = staged.suspendedAt;

      return result;
    },
  };

  const service = new OwnershipService(prisma as any, {} as any);
  service.verifyPrimaryOwnerPassword = async () => undefined;

  return { service, state, initialSessions, getSessionUpdateArgs: () => sessionUpdateArgs };
}

const input = {
  ownerId: "owner-1",
  password: "correct-password",
  reason: "Security policy violation",
} as any;

test("suspends owner and revokes all active sessions", async () => {
  const h = createHarness();

  await h.service.suspendOwner("primary-user", input);

  assert.equal(h.state.ownerStatus, "SUSPENDED");
  assert.deepEqual(
    h.state.sessions.filter((session) => session.userId === "target-user"),
    [
      { id: "session-1", userId: "target-user", revokedAt: NOW },
      { id: "session-2", userId: "target-user", revokedAt: NOW },
      h.initialSessions[2],
    ],
  );
});

test("uses the same database timestamp for suspension and session revocation", async () => {
  const h = createHarness();

  await h.service.suspendOwner("primary-user", input);

  assert.equal(h.state.suspendedAt?.getTime(), NOW.getTime());

  const revokedSessions = h.state.sessions.filter(
    (session) => session.userId === "target-user" && session.id !== "session-3",
  );

  for (const session of revokedSessions) {
    assert.equal(session.revokedAt?.getTime(), NOW.getTime());
  }

  assert.equal(
    h.getSessionUpdateArgs().where.revokedAt,
    null,
  );
  assert.equal(
    h.getSessionUpdateArgs().data.revokedAt.getTime(),
    NOW.getTime(),
  );
});

test("does not commit suspension when session revocation fails", async () => {
  const h = createHarness(true);

  await assert.rejects(
    h.service.suspendOwner("primary-user", input),
    /Session revocation failed/,
  );

  assert.equal(h.state.ownerStatus, "ACTIVE");
  assert.equal(h.state.suspendedAt, null);
  assert.deepEqual(h.state.sessions, h.initialSessions);
});
