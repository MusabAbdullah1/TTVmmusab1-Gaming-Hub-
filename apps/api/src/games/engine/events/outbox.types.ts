import { MatchEventEnvelope } from "./event.types";

export enum OutboxStatus {
  PENDING = "PENDING",
  PROCESSING = "PROCESSING",
  PROCESSED = "PROCESSED",
  FAILED = "FAILED",
}

export interface OutboxEvent<TPayload = Record<string, unknown>> {
  readonly id: string;
  readonly event: MatchEventEnvelope<TPayload>;
  readonly status: OutboxStatus;
  readonly attempts: number;
  readonly maxAttempts: number;
  readonly nextAttemptAt: Date | null;
  readonly lockedAt: Date | null;
  readonly processedAt: Date | null;
  readonly lastError: string | null;
  readonly createdAt: Date;
}

export interface OutboxProcessingResult {
  readonly eventId: string;
  readonly success: boolean;
  readonly processedAt: Date | null;
  readonly error?: string;
}

export interface OutboxRetryPolicy {
  readonly maxAttempts: number;
  readonly initialDelayMs: number;
  readonly maxDelayMs: number;
  readonly backoffMultiplier: number;
}