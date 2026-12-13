export enum EventProcessingStatus {
  PROCESSING = "PROCESSING",
  PROCESSED = "PROCESSED",
  FAILED = "FAILED",
}

export interface ProcessedEventRecord {
  readonly eventId: string;
  readonly handlerKey: string;
  readonly status: EventProcessingStatus;
  readonly startedAt: Date;
  readonly completedAt: Date | null;
  readonly attempts: number;
  readonly lastError: string | null;
}

export interface EventProcessingClaim {
  readonly eventId: string;
  readonly handlerKey: string;
  readonly claimToken: string;
  readonly claimedAt: Date;
  readonly lockExpiresAt: Date;
}

export type EventProcessingClaimResult =
  | {
      readonly status: "CLAIMED";
      readonly claim: EventProcessingClaim;
    }
  | {
      readonly status: "ALREADY_PROCESSED";
      readonly completedAt: Date | null;
    }
  | {
      readonly status: "BUSY";
      readonly lockExpiresAt: Date | null;
    }
  | {
      readonly status: "EXHAUSTED";
      readonly attempts: number;
      readonly maxAttempts: number;
      readonly lastError: string | null;
    };

export interface EventHandlerResult {
  readonly eventId: string;
  readonly handlerKey: string;
  readonly success: boolean;
  readonly duplicate: boolean;
  readonly processedAt: Date | null;
  readonly error?: string;
}