const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const { withPrisma } = require("../support/prisma.cjs");
const { OAuthService } = require("../../../test-dist/src/auth/oauth.service.js");

test("concurrent unlink requests cannot remove the last sign-in method", async () => {
  await withPrisma(async (prisma) => {
    const suffix = randomUUID();
    let userId;

    try {
      const user = await prisma.user.create({
        data: {
          displayName: `Verification ${suffix}`,
          username: `verification_${suffix.replace(/-/g, "").slice(0, 20)}`,
        },
        select: { id: true },
      });
      userId = user.id;

      await prisma.authIdentity.createMany({
        data: [
          {
            userId,
            provider: "GOOGLE",
            providerAccountId: `verification-google-${suffix}`,
            scopes: [],
          },
          {
            userId,
            provider: "TWITCH",
            providerAccountId: `verification-twitch-${suffix}`,
            scopes: [],
          },
        ],
      });

      const service = new OAuthService(prisma);
      const results = await Promise.allSettled([
        service.unlinkIdentity(userId, "GOOGLE"),
        service.unlinkIdentity(userId, "TWITCH"),
      ]);

      const fulfilled = results.filter(
        (result) => result.status === "fulfilled",
      );
      const rejected = results.filter(
        (result) => result.status === "rejected",
      );

      assert.equal(fulfilled.length, 1);
      assert.equal(rejected.length, 1);
      assert.equal(
        rejected[0].reason?.getStatus?.(),
        400,
      );
      assert.equal(
        rejected[0].reason?.message,
        "You cannot unlink your last sign-in method",
      );

      const remaining = await prisma.authIdentity.findMany({
        where: { userId },
        select: { provider: true },
      });

      assert.equal(remaining.length, 1);
      assert.ok(["GOOGLE", "TWITCH"].includes(remaining[0].provider));
    } finally {
      if (userId) {
        await prisma.user.deleteMany({
          where: { id: userId },
        });
      }
    }
  });
});
