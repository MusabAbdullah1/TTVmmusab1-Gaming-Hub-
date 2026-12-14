const { PrismaClient } = require("@hub/database");

function assertSafeTestDatabase() {
  const value = process.env.DATABASE_URL;
  if (!value) throw new Error("DATABASE_URL is required.");

  const url = new URL(value);
  const host = url.hostname.toLowerCase();
  const isLocal = ["localhost", "127.0.0.1", "::1"].includes(host);

  if (!isLocal) {
    throw new Error("Verification tests are restricted to a local PostgreSQL database.");
  }

  if (decodeURIComponent(url.pathname.replace(/^\/+/, "")) !== "gaming_hub") {
    throw new Error("Verification tests require the local gaming_hub database.");
  }
}

async function withPrisma(callback) {
  assertSafeTestDatabase();

  const prisma = new PrismaClient();
  try {
    await prisma.$connect();
    return await callback(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

module.exports = { assertSafeTestDatabase, withPrisma };
