const { PrismaClient } = require("@hub/database");
const { randomUUID } = require("node:crypto");
const { execFileSync } = require("node:child_process");

const TEMPLATE_DATABASE = "ownership_migration_validation";
const DOCKER_CONTAINER = "hub-postgres";

function runPsql(database, sql) {
  execFileSync(
    "docker",
    [
      "exec",
      DOCKER_CONTAINER,
      "psql",
      "-U", "hub",
      "-d", database,
      "-v", "ON_ERROR_STOP=1",
      "-c", sql,
    ],
    { stdio: "pipe", encoding: "utf8" },
  );
}

function getLocalDatabaseUrl() {
  const value = process.env.DATABASE_URL;
  if (!value) throw new Error("DATABASE_URL is required.");

  const url = new URL(value);
  const host = url.hostname.toLowerCase();
  const database = decodeURIComponent(url.pathname.replace(/^\/+/, ""));

  if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
    throw new Error("Ownership tests require local PostgreSQL.");
  }

  if (!["gaming_hub", TEMPLATE_DATABASE].includes(database)) {
    throw new Error("Unexpected source database for ownership tests.");
  }

  return url;
}

async function withOwnershipDatabase(callback) {
  const baseUrl = getLocalDatabaseUrl();
  const databaseName = `ownership_it_${randomUUID().replace(/-/g, "")}`;

  let testPrisma;
  let created = false;

  try {
    runPsql(
      "postgres",
      `SELECT pg_terminate_backend(pid)
       FROM pg_stat_activity
       WHERE datname = '${TEMPLATE_DATABASE}'
         AND pid <> pg_backend_pid()`,
    );

    runPsql(
      "postgres",
      `CREATE DATABASE "${databaseName}" TEMPLATE "${TEMPLATE_DATABASE}"`,
    );
    created = true;

    const testUrl = new URL(baseUrl.toString());
    testUrl.pathname = `/${databaseName}`;

    testPrisma = new PrismaClient({
      datasources: { db: { url: testUrl.toString() } },
    });

    await testPrisma.$connect();
    return await callback(testPrisma, databaseName);
  } finally {
    if (testPrisma) await testPrisma.$disconnect();

    if (created) {
      runPsql(
        "postgres",
        `SELECT pg_terminate_backend(pid)
         FROM pg_stat_activity
         WHERE datname = '${databaseName}'
           AND pid <> pg_backend_pid()`,
      );

      runPsql("postgres", `DROP DATABASE IF EXISTS "${databaseName}"`);
    }
  }
}

module.exports = { withOwnershipDatabase };
