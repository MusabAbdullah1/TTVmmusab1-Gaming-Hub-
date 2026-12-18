import {
  Injectable,
  InternalServerErrorException,
} from "@nestjs/common";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";

@Injectable()
export class OwnershipCryptoService {
  private getEncryptionKey(): Buffer {
    const raw = process.env.OWNERSHIP_TOTP_ENCRYPTION_KEY;

    if (!raw) {
      throw new InternalServerErrorException(
        "Ownership encryption key is missing",
      );
    }

    let key: Buffer;

    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      key = Buffer.from(raw, "hex");
    } else {
      key = Buffer.from(raw, "base64");
    }

    if (key.length !== 32) {
      throw new InternalServerErrorException(
        "Ownership encryption key must decode to 32 bytes",
      );
    }

    return key;
  }

  encrypt(value: string): string {
    if (typeof value !== "string" || value.length === 0) {
      throw new InternalServerErrorException(
        "Cannot encrypt an empty ownership secret",
      );
    }

    const iv = randomBytes(12);
    const cipher = createCipheriv(
      "aes-256-gcm",
      this.getEncryptionKey(),
      iv,
    );

    const encrypted = Buffer.concat([
      cipher.update(value, "utf8"),
      cipher.final(),
    ]);

    const tag = cipher.getAuthTag();

    return [
      "v1",
      iv.toString("base64"),
      tag.toString("base64"),
      encrypted.toString("base64"),
    ].join(".");
  }

  decrypt(value: string): string {
    try {
      const parts = value.split(".");

      if (
        parts.length !== 4 ||
        parts[0] !== "v1" ||
        !parts[1] ||
        !parts[2] ||
        !parts[3]
      ) {
        throw new Error("Invalid encrypted ownership secret");
      }

      const iv = Buffer.from(parts[1], "base64");
      const tag = Buffer.from(parts[2], "base64");
      const encrypted = Buffer.from(parts[3], "base64");

      if (iv.length !== 12 || tag.length !== 16 || encrypted.length === 0) {
        throw new Error("Invalid encrypted ownership secret");
      }

      const decipher = createDecipheriv(
        "aes-256-gcm",
        this.getEncryptionKey(),
        iv,
      );

      decipher.setAuthTag(tag);

      return Buffer.concat([
        decipher.update(encrypted),
        decipher.final(),
      ]).toString("utf8");
    } catch {
      throw new InternalServerErrorException(
        "Unable to decrypt ownership secret",
      );
    }
  }
}
