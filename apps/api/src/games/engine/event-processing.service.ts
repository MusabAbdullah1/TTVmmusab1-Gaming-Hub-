import {
  ConflictException,
  Injectable,
} from "@nestjs/common";

import { Prisma } from "@hub/database";
import { randomUUID } from "node:crypto";

import { PrismaService } from "../../database/prisma.service";

import {
  EventProcessingClaim,
  EventProcessingClaimResult,
} from "./events/event-processing.types";

interface ProcessingClaimRow {
  eventId: string;
  handlerKey: string;
  claimToken: string;
  claimedAt: Date;
  lockExpiresAt: Date;
}

interface ProcessingStateRow {
  claimState: "PROCESSED" | "BUSY" | "EXHAUSTED";
  lockExpiresAt: Date | null;
  completedAt: Date | null;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
}

@Injectable()
export class EventProcessingService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  async claim(
    eventId: string,
    handlerKey: string,
    lockDurationMs = 30_000,
    maxAttempts = 5,
  ): Promise<EventProcessingClaimResult> {
    this.validateIdentifiers(eventId, handlerKey);
    this.validateLockDuration(lockDurationMs);
    this.validateMaxAttempts(maxAttempts);

    const recordId = randomUUID();
    const claimToken = randomUUID();

    const rows = await this.prisma.$queryRaw<
      ProcessingClaimRow[]
    >`
      INSERT INTO "ProcessedEvent" (
        "id",
        "eventId",
        "handlerKey",
        "status",
        "startedAt",
        "lockExpiresAt",
        "claimToken",
        "attempts"
      )
      VALUES (
        ${recordId},
        ${eventId},
        ${handlerKey},
        'PROCESSING'::"EventProcessingStatus",
        NOW(),
        NOW() + (
          ${lockDurationMs} * INTERVAL '1 millisecond'
        ),
        ${claimToken},
        1
      )
      ON CONFLICT ("eventId", "handlerKey")
      DO UPDATE SET
        "status" = 'PROCESSING'::"EventProcessingStatus",
        "startedAt" = NOW(),
        "completedAt" = NULL,
        "lockExpiresAt" = NOW() + (
          ${lockDurationMs} * INTERVAL '1 millisecond'
        ),
        "claimToken" = ${claimToken},
        "attempts" = "ProcessedEvent"."attempts" + 1,
        "lastError" = NULL
      WHERE
        "ProcessedEvent"."status" <> 'PROCESSED'::"EventProcessingStatus"
        AND "ProcessedEvent"."attempts" < ${maxAttempts}
        AND (
          "ProcessedEvent"."status" <> 'PROCESSING'::"EventProcessingStatus"
          OR "ProcessedEvent"."lockExpiresAt" IS NULL
          OR "ProcessedEvent"."lockExpiresAt" <= NOW()
        )
      RETURNING
        "eventId",
        "handlerKey",
        "claimToken",
        "startedAt" AS "claimedAt",
        "lockExpiresAt";
    `;

    if (rows[0]) {
      return {
        status: "CLAIMED",
        claim: rows[0],
      };
    }

    await this.prisma.$executeRaw`
      UPDATE "ProcessedEvent"
      SET
        "status" = 'FAILED'::"EventProcessingStatus",
        "lockExpiresAt" = NULL,
        "claimToken" = NULL,
        "lastError" = COALESCE(
          "lastError",
          'Processing lock expired after maximum attempts.'
        )
      WHERE
        "eventId" = ${eventId}
        AND "handlerKey" = ${handlerKey}
        AND "status" = 'PROCESSING'::"EventProcessingStatus"
        AND "attempts" >= ${maxAttempts}
        AND (
          "lockExpiresAt" IS NULL
          OR "lockExpiresAt" <= NOW()
        );
    `;

    const states = await this.prisma.$queryRaw<
      ProcessingStateRow[]
    >`
      SELECT
        CASE
          WHEN "status" = 'PROCESSED'::"EventProcessingStatus"
            THEN 'PROCESSED'
          WHEN "status" = 'PROCESSING'::"EventProcessingStatus"
            AND "lockExpiresAt" > NOW()
            THEN 'BUSY'
          ELSE 'EXHAUSTED'
        END AS "claimState",
        "lockExpiresAt",
        "completedAt",
        "attempts",
        ${maxAttempts}::INTEGER AS "maxAttempts",
        "lastError"
      FROM "ProcessedEvent"
      WHERE
        "eventId" = ${eventId}
        AND "handlerKey" = ${handlerKey};
    `;

    const state = states[0];

    if (!state) {
      throw new ConflictException(
        "Unable to determine event processing claim state.",
      );
    }

    if (state.claimState === "PROCESSED") {
      return {
        status: "ALREADY_PROCESSED",
        completedAt: state.completedAt,
      };
    }

    if (state.claimState === "BUSY") {
      return {
        status: "BUSY",
        lockExpiresAt: state.lockExpiresAt,
      };
    }

    return {
      status: "EXHAUSTED",
      attempts: state.attempts,
      maxAttempts: state.maxAttempts,
      lastError: state.lastError,
    };
  }

  /**
   * Marks an event as processed using an existing transaction.
   * The claim token is intentionally retained after completion
   * so the dispatcher can safely confirm the same claim afterward.
   */
  async markProcessedInTransaction(
    tx: Prisma.TransactionClient,
    claim: EventProcessingClaim,
  ): Promise<void> {
    this.validateClaim(claim);

    const updated = await tx.$executeRaw`
      UPDATE "ProcessedEvent"
      SET
        "status" = 'PROCESSED'::"EventProcessingStatus",
        "completedAt" = NOW(),
        "lockExpiresAt" = NULL,
        "lastError" = NULL
      WHERE
        "eventId" = ${claim.eventId}
        AND "handlerKey" = ${claim.handlerKey}
        AND "claimToken" = ${claim.claimToken}
        AND "status" = 'PROCESSING'::"EventProcessingStatus"
        AND "lockExpiresAt" > NOW();
    `;

    if (updated !== 1) {
      throw new ConflictException(
        "Event claim expired or ownership changed before completion.",
      );
    }
  }

  async markProcessed(
    claim: EventProcessingClaim,
  ): Promise<void> {
    this.validateClaim(claim);

    const updated = await this.prisma.$executeRaw`
      UPDATE "ProcessedEvent"
      SET
        "status" = 'PROCESSED'::"EventProcessingStatus",
        "completedAt" = NOW(),
        "lockExpiresAt" = NULL,
        "lastError" = NULL
      WHERE
        "eventId" = ${claim.eventId}
        AND "handlerKey" = ${claim.handlerKey}
        AND "claimToken" = ${claim.claimToken}
        AND "status" = 'PROCESSING'::"EventProcessingStatus"
        AND "lockExpiresAt" > NOW();
    `;

    if (updated === 1) {
      return;
    }

    const existing = await this.prisma.processedEvent.findFirst({
      where: {
        eventId: claim.eventId,
        handlerKey: claim.handlerKey,
        claimToken: claim.claimToken,
        status: "PROCESSED",
      },
      select: { id: true },
    });

    if (existing) {
      return;
    }

    throw new ConflictException(
      "Event claim expired or ownership changed before completion.",
    );
  }

  async markFailed(
    claim: EventProcessingClaim,
    error: unknown,
  ): Promise<void> {
    this.validateClaim(claim);

    const message =
      error instanceof Error
        ? error.message
        : "Unknown event processing error";

    const lastError = message.slice(0, 4000);

    const updated = await this.prisma.$executeRaw`
      UPDATE "ProcessedEvent"
      SET
        "status" = 'FAILED'::"EventProcessingStatus",
        "completedAt" = NULL,
        "lockExpiresAt" = NULL,
        "claimToken" = NULL,
        "lastError" = ${lastError}
      WHERE
        "eventId" = ${claim.eventId}
        AND "handlerKey" = ${claim.handlerKey}
        AND "claimToken" = ${claim.claimToken}
        AND "status" = 'PROCESSING'::"EventProcessingStatus"
        AND "lockExpiresAt" > NOW();
    `;

    if (updated !== 1) {
      throw new ConflictException(
        "Event claim expired or ownership changed before failure was recorded.",
      );
    }
  }

  private validateIdentifiers(
    eventId: string,
    handlerKey: string,
  ): void {
    if (!eventId?.trim() || !handlerKey?.trim()) {
      throw new TypeError(
        "Event ID and handler key are required.",
      );
    }
  }

  private validateLockDuration(
    lockDurationMs: number,
  ): void {
    if (
      !Number.isInteger(lockDurationMs) ||
      lockDurationMs < 1_000
    ) {
      throw new RangeError(
        "Lock duration must be at least 1000ms.",
      );
    }
  }

  private validateMaxAttempts(
    maxAttempts: number,
  ): void {
    if (
      !Number.isInteger(maxAttempts) ||
      maxAttempts < 1
    ) {
      throw new RangeError(
        "Maximum attempts must be a positive integer.",
      );
    }
  }

  private validateClaim(
    claim: EventProcessingClaim,
  ): void {
    if (
      !claim ||
      !claim.eventId?.trim() ||
      !claim.handlerKey?.trim() ||
      !claim.claimToken?.trim()
    ) {
      throw new TypeError(
        "A valid event processing claim is required.",
      );
    }
  }
}
