import { Injectable } from "@nestjs/common";
import {
  generateSecret,
  generateURI,
  verify,
} from "otplib";

export interface OwnershipTotpVerification {
  valid: boolean;
  timeStep: number | null;
}

@Injectable()
export class OwnershipTotpService {
  private readonly period = 30;
  private readonly issuer = "Gaming Hub";

  generateSecret(): string {
    return generateSecret({ length: 20 });
  }

  generateUri(secret: string, accountLabel: string): string {
    if (!secret || !accountLabel.trim()) {
      throw new Error("TOTP secret and account label are required");
    }

    return generateURI({
      issuer: this.issuer,
      label: accountLabel,
      secret,
      period: this.period,
      digits: 6,
      algorithm: "sha1",
    });
  }

  async verifyToken(
    secret: string,
    token: string,
    afterTimeStep?: number,
    epochSeconds = Math.floor(Date.now() / 1000),
  ): Promise<OwnershipTotpVerification> {
    if (
      !secret ||
      !/^\d{6}$/.test(token) ||
      !Number.isFinite(epochSeconds) ||
      epochSeconds < 0
    ) {
      return { valid: false, timeStep: null };
    }

    const result = await verify({
      secret,
      token,
      epoch: epochSeconds,
      period: this.period,
      digits: 6,
      algorithm: "sha1",
      epochTolerance: 0,
      afterTimeStep,
    });

    if (!result.valid) {
      return { valid: false, timeStep: null };
    }

    return {
      valid: true,
      timeStep: Math.floor(epochSeconds / this.period),
    };
  }
}
