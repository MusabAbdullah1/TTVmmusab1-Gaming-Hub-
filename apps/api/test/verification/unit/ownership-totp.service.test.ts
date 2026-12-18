import assert = require("node:assert/strict");
import { test } from "node:test";
import { generate } from "otplib";
import { OwnershipTotpService } from "../../../src/ownership/services/ownership-totp.service";

const EPOCH = 1_800_000_000;

test("generates a Base32 secret", () => {
  const service = new OwnershipTotpService();
  const secret = service.generateSecret();

  assert.match(secret, /^[A-Z2-7]+=*$/);
  assert.ok(secret.length >= 16);
});

test("generates a compatible authenticator URI", () => {
  const service = new OwnershipTotpService();
  const secret = service.generateSecret();
  const uri = service.generateUri(secret, "owner@example.com");

  assert.ok(uri.startsWith("otpauth://totp/"));
  assert.ok(uri.includes("Gaming%20Hub"));
  assert.ok(uri.includes("secret="));
  const parsed = new URL(uri);
  assert.ok(parsed.searchParams.get("period") === null || parsed.searchParams.get("period") === "30");
  assert.ok(parsed.searchParams.get("digits") === null || parsed.searchParams.get("digits") === "6");
  assert.ok(parsed.searchParams.get("algorithm") === null || parsed.searchParams.get("algorithm") === "SHA1");
});

test("accepts a valid TOTP token", async () => {
  const service = new OwnershipTotpService();
  const secret = service.generateSecret();

  const token = await generate({
    secret,
    epoch: EPOCH,
    period: 30,
    digits: 6,
    algorithm: "sha1",
  });

  const result = await service.verifyToken(
    secret,
    token,
    undefined,
    EPOCH,
  );

  assert.deepEqual(result, {
    valid: true,
    timeStep: Math.floor(EPOCH / 30),
  });
});

test("rejects an incorrect TOTP token", async () => {
  const service = new OwnershipTotpService();
  const secret = service.generateSecret();

  const result = await service.verifyToken(
    secret,
    "000000",
    undefined,
    EPOCH,
  );

  assert.equal(result.valid, false);
  assert.equal(result.timeStep, null);
});

test("rejects a token from an already-used time step", async () => {
  const service = new OwnershipTotpService();
  const secret = service.generateSecret();

  const token = await generate({
    secret,
    epoch: EPOCH,
    period: 30,
    digits: 6,
    algorithm: "sha1",
  });

  const result = await service.verifyToken(
    secret,
    token,
    Math.floor(EPOCH / 30),
    EPOCH,
  );

  assert.equal(result.valid, false);
  assert.equal(result.timeStep, null);
});

test("rejects malformed tokens", async () => {
  const service = new OwnershipTotpService();

  for (const token of ["12345", "1234567", "abcdef", "12 345"]) {
    const result = await service.verifyToken(
      "JBSWY3DPEHPK3PXP",
      token,
      undefined,
      EPOCH,
    );

    assert.equal(result.valid, false);
    assert.equal(result.timeStep, null);
  }
});

test("rejects missing secrets and invalid timestamps", async () => {
  const service = new OwnershipTotpService();

  assert.deepEqual(
    await service.verifyToken("", "123456", undefined, EPOCH),
    { valid: false, timeStep: null },
  );

  assert.deepEqual(
    await service.verifyToken(
      "JBSWY3DPEHPK3PXP",
      "123456",
      undefined,
      Number.NaN,
    ),
    { valid: false, timeStep: null },
  );
});

test("rejects an empty authenticator account label", () => {
  const service = new OwnershipTotpService();

  assert.throws(
    () => service.generateUri("JBSWY3DPEHPK3PXP", " "),
    /required/,
  );
});
