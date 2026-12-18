import assert = require("node:assert/strict");
import { test } from "node:test";
import { InternalServerErrorException } from "@nestjs/common";
import { OwnershipCryptoService } from "../../../src/ownership/services/ownership-crypto.service";

const VALID_KEY = "a".repeat(64);

function withKey<T>(key: string | undefined, callback: () => T): T {
  const previous = process.env.OWNERSHIP_TOTP_ENCRYPTION_KEY;

  if (key === undefined) {
    delete process.env.OWNERSHIP_TOTP_ENCRYPTION_KEY;
  } else {
    process.env.OWNERSHIP_TOTP_ENCRYPTION_KEY = key;
  }

  try {
    return callback();
  } finally {
    if (previous === undefined) {
      delete process.env.OWNERSHIP_TOTP_ENCRYPTION_KEY;
    } else {
      process.env.OWNERSHIP_TOTP_ENCRYPTION_KEY = previous;
    }
  }
}

test("encrypts and decrypts an ownership secret", () => {
  withKey(VALID_KEY, () => {
    const service = new OwnershipCryptoService();
    const secret = "ownership-totp-secret-123";

    const encrypted = service.encrypt(secret);

    assert.notEqual(encrypted, secret);
    assert.equal(service.decrypt(encrypted), secret);
    assert.match(encrypted, /^v1\./);
  });
});

test("uses a different random IV for repeated encryption", () => {
  withKey(VALID_KEY, () => {
    const service = new OwnershipCryptoService();
    const secret = "same-secret";

    const first = service.encrypt(secret);
    const second = service.encrypt(secret);

    assert.notEqual(first, second);
    assert.equal(service.decrypt(first), secret);
    assert.equal(service.decrypt(second), secret);
  });
});

test("rejects modified encrypted data", () => {
  withKey(VALID_KEY, () => {
    const service = new OwnershipCryptoService();
    const encrypted = service.encrypt("secret-value");
    const parts = encrypted.split(".");

    parts[3] =
      (parts[3][0] === "A" ? "B" : "A") + parts[3].slice(1);

    assert.throws(
      () => service.decrypt(parts.join(".")),
      InternalServerErrorException,
    );
  });
});

test("rejects malformed encrypted data", () => {
  withKey(VALID_KEY, () => {
    const service = new OwnershipCryptoService();

    assert.throws(
      () => service.decrypt("invalid-format"),
      InternalServerErrorException,
    );
  });
});

test("rejects encryption when the key is missing", () => {
  withKey(undefined, () => {
    const service = new OwnershipCryptoService();

    assert.throws(
      () => service.encrypt("secret-value"),
      InternalServerErrorException,
    );
  });
});

test("rejects encryption when the key has an invalid length", () => {
  withKey("short-key", () => {
    const service = new OwnershipCryptoService();

    assert.throws(
      () => service.encrypt("secret-value"),
      InternalServerErrorException,
    );
  });
});

test("does not decrypt data with a different key", () => {
  withKey(VALID_KEY, () => {
    const service = new OwnershipCryptoService();
    const encrypted = service.encrypt("secret-value");

    withKey("b".repeat(64), () => {
      assert.throws(
        () => service.decrypt(encrypted),
        InternalServerErrorException,
      );
    });
  });
});
