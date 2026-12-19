require("reflect-metadata");
require("ts-node/register");

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { OwnershipService } = require("../dist/ownership/services/ownership.service");

function createService(sendOwnershipNotification) {
  const service = Object.create(OwnershipService.prototype);
  service.mailService = { sendOwnershipNotification };
  return service;
}

const details = {
  event: "TRANSFER_REQUESTED",
  targetName: "Target Owner",
  scheduledAt: new Date("2026-12-20T12:00:00.000Z"),
};

test("deduplicates recipient emails and ignores empty addresses", async () => {
  const sent = [];
  const service = createService(async (email, data) => {
    sent.push({ email, data });
  });

  await service.notifyOwnershipMembers([
    { email: "owner@example.com", name: "Owner One" },
    { email: "OWNER@example.com", name: "Owner Duplicate" },
    { email: "   ", name: "No Email" },
    { email: "backup@example.com", name: "Backup Owner" },
  ], details);

  assert.equal(sent.length, 2);
  assert.deepEqual(
    sent.map((item) => item.email.toLowerCase()).sort(),
    ["backup@example.com", "owner@example.com"],
  );
});

test("continues when an email delivery fails", async () => {
  const sent = [];
  const errors = [];
  const originalError = console.error;
  console.error = (...args) => errors.push(args);

  try {
    const service = createService(async (email) => {
      sent.push(email);
      if (email === "failed@example.com") {
        throw new Error("Delivery failed");
      }
    });

    await assert.doesNotReject(() =>
      service.notifyOwnershipMembers([
        { email: "failed@example.com", name: "Failed Owner" },
        { email: "success@example.com", name: "Successful Owner" },
      ], details),
    );

    assert.equal(sent.length, 2);
    assert.equal(errors.length, 1);
  } finally {
    console.error = originalError;
  }
});


const { MailService } = require("../dist/mail/mail.service");

test("sends the correct subject and message for all ownership events", async () => {
  const events = [
    ["TRANSFER_REQUESTED", "requested"],
    ["TRANSFER_CANCELLED", "cancelled"],
    ["TRANSFER_COMPLETED", "completed"],
    ["TRANSFER_AUTO_CANCELLED", "automatically cancelled"],
  ];

  process.env.MAIL_FROM = "test@gaminghub.example";

  for (const [event, subjectText] of events) {
    let payload;

    const service = Object.create(MailService.prototype);
    service.resend = {
      emails: {
        send: async (data) => {
          payload = data;
          return { error: null };
        },
      },
    };

    await service.sendOwnershipNotification("owner@example.com", {
      event,
      recipientName: "Platform Owner",
      targetName: "New Owner",
      scheduledAt: new Date("2026-12-20T12:00:00.000Z"),
      reason: "Ownership transition",
    });

    assert.ok(payload.subject.includes(subjectText));
    assert.equal(payload.to, "owner@example.com");
    assert.match(payload.text, /Platform Owner/);
    assert.match(payload.text, /New Owner/);
    assert.match(payload.text, /Ownership transition/);
    assert.match(payload.text, /2026-12-20T12:00:00.000Z/);
  }
});

test("omits the scheduled time when it is null", async () => {
  let payload;

  const service = Object.create(MailService.prototype);
  service.resend = {
    emails: {
      send: async (data) => {
        payload = data;
        return { error: null };
      },
    },
  };

  await service.sendOwnershipNotification("owner@example.com", {
    event: "TRANSFER_CANCELLED",
    recipientName: "Platform Owner",
    targetName: "New Owner",
    scheduledAt: null,
  });

  assert.doesNotMatch(payload.text, /Scheduled transfer time/);
});

const { OwnershipSchedulerService } = require("../dist/ownership/services/ownership-scheduler.service");

function createSchedulerScenario(options = {}) {
  const sent = [];
  const operations = [];
  const now = new Date("2026-12-21T12:00:00.000Z");
  const scheduledAt = options.scheduledAt ?? new Date("2026-12-20T12:00:00.000Z");

  const currentPrimary = {
    id: "primary-id",
    userId: "primary-user",
    type: "PRIMARY_OWNER",
    status: options.currentStatus ?? "ACTIVE",
  };

  const target = {
    id: "target-id",
    userId: "target-user",
    type: options.targetType ?? "OWNER",
    status: options.targetStatus ?? "ACTIVE",
  };

  const transfer = {
    id: "transfer-id",
    type: "VOLUNTARY",
    status: "PENDING",
    fromOwnerId: "primary-id",
    toOwnerId: "target-id",
    actorUserId: "actor-user",
    reason: "Approved ownership transition",
    scheduledAt,
    toOwner: { user: { displayName: "New Owner" } },
  };

  const tx = {
    $queryRaw: async () => {
      if (!operations.includes("lock")) {
        operations.push("lock");
        return [{ id: "platform" }];
      }
      return [{ now }];
    },
    platformOwnership: {
      findUnique: async () => ({
        primaryOwnerId: "primary-id",
        activeProcessType: "VOLUNTARY_TRANSFER",
        activeProcessId: "transfer-id",
        primaryOwner: currentPrimary,
      }),
      update: async () => operations.push("ownership-update"),
    },
    ownershipTransfer: {
      findUnique: async () => transfer,
      updateMany: async () => {
        operations.push("transfer-update");
        return { count: options.updateCount ?? 1 };
      },
    },
    platformOwner: {
      findUnique: async () => target,
      findMany: async () => [{
        user: { email: "owner@example.com", displayName: "Platform Owner" },
      }],
      update: async () => operations.push("owner-update"),
    },
    auditLog: {
      create: async () => operations.push("audit"),
    },
    ownershipHistory: {
      create: async () => operations.push("history"),
    },
  };

  const service = Object.create(OwnershipSchedulerService.prototype);
  service.prisma = {
    $transaction: async (callback) => callback(tx),
  };
  service.mailService = {
    sendOwnershipNotification: async (email, details) => {
      sent.push({ email, details });
    },
  };
  service.logger = {
    error: () => {},
  };

  return { service, sent, operations };
}

test("automatically cancels transfer when current primary owner is ineligible", async () => {
  const scenario = createSchedulerScenario({ currentStatus: "SUSPENDED" });

  await scenario.service.processVoluntaryTransfer();

  assert.equal(scenario.sent.length, 1);
  assert.equal(scenario.sent[0].details.event, "TRANSFER_AUTO_CANCELLED");
  assert.match(scenario.sent[0].details.reason, /Current primary owner/);
  assert.ok(scenario.operations.includes("audit"));
});

test("automatically cancels transfer when target owner is ineligible", async () => {
  const scenario = createSchedulerScenario({ targetStatus: "SUSPENDED" });

  await scenario.service.processVoluntaryTransfer();

  assert.equal(scenario.sent.length, 1);
  assert.equal(scenario.sent[0].details.event, "TRANSFER_AUTO_CANCELLED");
  assert.match(scenario.sent[0].details.reason, /Target owner/);
  assert.ok(scenario.operations.includes("audit"));
});

test("completes an eligible transfer after its scheduled time", async () => {
  const scenario = createSchedulerScenario();

  await scenario.service.processVoluntaryTransfer();

  assert.equal(scenario.sent.length, 1);
  assert.equal(scenario.sent[0].details.event, "TRANSFER_COMPLETED");
  assert.ok(scenario.operations.includes("ownership-update"));
  assert.equal(scenario.operations.filter((item) => item === "history").length, 2);
  assert.ok(scenario.operations.includes("audit"));
});

test("does not send notification before the scheduled time", async () => {
  const scenario = createSchedulerScenario({
    scheduledAt: new Date("2026-12-22T12:00:00.000Z"),
  });

  await scenario.service.processVoluntaryTransfer();

  assert.equal(scenario.sent.length, 0);
  assert.equal(scenario.operations.includes("transfer-update"), false);
});

test("does not notify when transfer status update fails", async () => {
  const scenario = createSchedulerScenario({ updateCount: 0 });

  await scenario.service.processVoluntaryTransfer();

  assert.equal(scenario.sent.length, 0);
  assert.equal(scenario.operations.includes("audit"), false);
});
