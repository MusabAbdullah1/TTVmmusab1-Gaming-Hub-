
import { isDeepStrictEqual } from "node:util";

import {
  ConflictException,
  Injectable,
} from "@nestjs/common";

import {
  Prisma,
  OutboxEvent as DbOutboxEvent,
} from "@hub/database";

import { PrismaService } from "../../database/prisma.service";
import { MatchEventEnvelope } from "./events/event.types";
import {
  OutboxProcessingResult,
  OutboxRetryPolicy,
} from "./events/outbox.types";

const DEFAULT_RETRY_POLICY: OutboxRetryPolicy = {
  maxAttempts: 5,
  initialDelayMs: 1_000,
  maxDelayMs: 60_000,
  backoffMultiplier: 2,
};

interface OutboxFailureRow {
  eventId: string;
  attempts: number;
  maxAttempts: number;
}

@Injectable()
export class OutboxService {
  constructor(private readonly prisma: PrismaService) {}

  async enqueue<TPayload>(
    tx: Prisma.TransactionClient,
    event: MatchEventEnvelope<TPayload>,
  ): Promise<DbOutboxEvent> {
    const created = await tx.outboxEvent.upsert({
      where: { eventId: event.eventId },
      create: {
        eventId: event.eventId,
        eventVersion: event.eventVersion,
        aggregateVersion: event.aggregateVersion,
        occurredAt: event.occurredAt,
        matchId: event.matchId,
        type: event.type,
        payload: event.payload as Prisma.InputJsonValue,
      },
      update: {},
    });

    const sameEvent =
      created.eventVersion === event.eventVersion &&
      created.aggregateVersion === event.aggregateVersion &&
      created.matchId === event.matchId &&
      created.type === event.type &&
      created.occurredAt.getTime() === event.occurredAt.getTime() &&
      isDeepStrictEqual(created.payload, event.payload);

    if (!sameEvent) {
      throw new ConflictException(
        "Event ID was already used with different event content.",
      );
    }

    return created;
  }

  /**
   * Claims only events that have at least one registered consumer.
   * The returned lockedAt value is the claim token.
   */
  async claimBatch(
    limit = 20,
    lockDurationMs = 30_000,
    supportedEventTypes: readonly string[] = [],
  ): Promise<DbOutboxEvent[]> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
      throw new RangeError("Batch limit must be between 1 and 500.");
    }

    this.validateLockDuration(lockDurationMs);

    if (!Array.isArray(supportedEventTypes)) {
      throw new TypeError("Supported event types must be an array.");
    }

    if (
      supportedEventTypes.some(
        (type) => typeof type !== "string",
      )
    ) {
      throw new TypeError(
        "Every supported event type must be a string.",
      );
    }

    const uniqueTypes = [
      ...new Set(
        supportedEventTypes
          .map((type) => type.trim())
          .filter(Boolean),
      ),
    ];

    if (uniqueTypes.length === 0) {
      return [];
    }

    return this.prisma.$transaction(async (tx) => {
      const eventTypesSql = Prisma.join(uniqueTypes);

      // Permanently fail events whose retry budget is exhausted.
      // Expired or missing locks are both considered abandoned claims.
      await tx.$executeRaw`
        WITH exhausted AS (
          SELECT "id"
          FROM "OutboxEvent"
          WHERE
            "type" IN (${eventTypesSql})
            AND "attempts" >= "maxAttempts"
            AND (
              "status" = 'PENDING'::"OutboxStatus"
              OR (
                "status" = 'PROCESSING'::"OutboxStatus"
                AND (
                  "lockedAt" IS NULL
                  OR "lockedAt" <= NOW() - (
                    ${lockDurationMs} * INTERVAL '1 millisecond'
                  )
                )
              )
            )
          ORDER BY "createdAt" ASC
          FOR UPDATE SKIP LOCKED
        )
        UPDATE "OutboxEvent" AS event
        SET
          "status" = 'FAILED'::"OutboxStatus",
          "lockedAt" = NULL,
          "nextAttemptAt" = NULL,
          "lastError" = COALESCE(
            event."lastError",
            'Maximum processing attempts exhausted.'
          )
        FROM exhausted
        WHERE event."id" = exhausted."id";
      `;

      // Claim due events and recover abandoned processing claims.
      return tx.$queryRaw<DbOutboxEvent[]>`
        WITH candidates AS (
          SELECT "id"
          FROM "OutboxEvent"
          WHERE
            "type" IN (${eventTypesSql})
            AND "attempts" < "maxAttempts"
            AND (
              (
                "status" = 'PENDING'::"OutboxStatus"
                AND (
                  "nextAttemptAt" IS NULL
                  OR "nextAttemptAt" <= NOW()
                )
              )
              OR (
                "status" = 'PROCESSING'::"OutboxStatus"
                AND (
                  "lockedAt" IS NULL
                  OR "lockedAt" <= NOW() - (
                    ${lockDurationMs} * INTERVAL '1 millisecond'
                  )
                )
              )
            )
          ORDER BY "createdAt" ASC
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED
        )
        UPDATE "OutboxEvent" AS event
        SET
          "status" = 'PROCESSING'::"OutboxStatus",
          "attempts" = event."attempts" + 1,
          "lockedAt" = date_trunc('milliseconds', NOW())
        FROM candidates
        WHERE event."id" = candidates."id"
        RETURNING event.*;
      `;
    });
  }

  async markProcessed(
    eventId: string,
    lockedAt: Date,
    lockDurationMs = 30_000,
  ): Promise<OutboxProcessingResult> {
    this.validateClaimToken(lockedAt);
    this.validateLockDuration(lockDurationMs);

    const rows = await this.prisma.$queryRaw<
      { eventId: string; processedAt: Date }[]
    >`
      UPDATE "OutboxEvent"
      SET
        "status" = 'PROCESSED'::"OutboxStatus",
        "processedAt" = NOW(),
        "lockedAt" = NULL,
        "nextAttemptAt" = NULL,
        "lastError" = NULL
      WHERE
        "eventId" = ${eventId}
        AND "status" = 'PROCESSING'::"OutboxStatus"
        AND "lockedAt" = ${lockedAt}
        AND "lockedAt" > NOW() - (
          ${lockDurationMs} * INTERVAL '1 millisecond'
        )
      RETURNING "eventId", "processedAt";
    `;

    const processed = rows[0];

    if (!processed) {
      throw new ConflictException(
        "Event claim expired or changed before processing completed.",
      );
    }

    return {
      eventId: processed.eventId,
      success: true,
      processedAt: processed.processedAt,
    };
  }

  async markFailedOrRetry(
    eventId: string,
    lockedAt: Date,
    error: unknown,
    policy: OutboxRetryPolicy = DEFAULT_RETRY_POLICY,
    lockDurationMs = 30_000,
  ): Promise<OutboxProcessingResult> {
    this.validateClaimToken(lockedAt);
    this.validateLockDuration(lockDurationMs);
    this.validateRetryPolicy(policy);

    const message =
      error instanceof Error
        ? error.message
        : "Unknown event processing error";

    const lastError = message.slice(0, 4000);

    const rows = await this.prisma.$queryRaw<
      OutboxFailureRow[]
    >`
      UPDATE "OutboxEvent"
      SET
        "status" = CASE
          WHEN "attempts" >= LEAST(
            "maxAttempts",
            ${policy.maxAttempts}
          )
          THEN 'FAILED'::"OutboxStatus"
          ELSE 'PENDING'::"OutboxStatus"
        END,
        "lockedAt" = NULL,
        "nextAttemptAt" = CASE
          WHEN "attempts" >= LEAST(
            "maxAttempts",
            ${policy.maxAttempts}
          )
          THEN NULL
          ELSE NOW() + (
            LEAST(
              ${policy.initialDelayMs}::DOUBLE PRECISION
              * POWER(
                ${policy.backoffMultiplier}::DOUBLE PRECISION,
                GREATEST("attempts" - 1, 0)
              ),
              ${policy.maxDelayMs}::DOUBLE PRECISION
            ) * INTERVAL '1 millisecond'
          )
        END,
        "lastError" = ${lastError}
      WHERE
        "eventId" = ${eventId}
        AND "status" = 'PROCESSING'::"OutboxStatus"
        AND "lockedAt" = ${lockedAt}
        AND "lockedAt" > NOW() - (
          ${lockDurationMs} * INTERVAL '1 millisecond'
        )
      RETURNING
        "eventId",
        "attempts",
        "maxAttempts";
    `;

    const failed = rows[0];

    if (!failed) {
      throw new ConflictException(
        "Event claim expired or changed before failure could be recorded.",
      );
    }

    return {
      eventId: failed.eventId,
      success: false,
      processedAt: null,
      error: lastError,
    };
  }

  private validateClaimToken(lockedAt: Date): void {
    if (
      !(lockedAt instanceof Date) ||
      Number.isNaN(lockedAt.getTime())
    ) {
      throw new TypeError("A valid claim token is required.");
    }
  }

  private validateLockDuration(lockDurationMs: number): void {
    if (!Number.isInteger(lockDurationMs) || lockDurationMs < 1_000) {
      throw new RangeError("Lock duration must be at least 1000ms.");
    }
  }

  private validateRetryPolicy(policy: OutboxRetryPolicy): void {
    if (
      !policy ||
      !Number.isInteger(policy.maxAttempts) ||
      policy.maxAttempts < 1 ||
      !Number.isFinite(policy.initialDelayMs) ||
      policy.initialDelayMs < 0 ||
      !Number.isFinite(policy.maxDelayMs) ||
      policy.maxDelayMs < 0 ||
      !Number.isFinite(policy.backoffMultiplier) ||
      policy.backoffMultiplier < 1
    ) {
      throw new RangeError("Invalid outbox retry policy.");
    }
  }
}
