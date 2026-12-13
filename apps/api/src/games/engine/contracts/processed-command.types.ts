export enum ProcessedCommandStatus {
  PROCESSING = "PROCESSING",
  COMPLETED = "COMPLETED",
  FAILED = "FAILED",
}

/**
 * Identifies a command submitted to the Game Engine.
 * commandId must remain unchanged when retrying the same request.
 */
export interface ProcessedCommandRequest {
  readonly commandId: string;
  readonly commandType: string;
  readonly matchId?: string;
  readonly payloadHash: string;
}

/**
 * Persistent command record used for idempotency and auditing.
 */
export interface ProcessedCommandRecord {
  readonly commandId: string;
  readonly commandType: string;
  readonly matchId: string | null;
  readonly payloadHash: string;
  readonly status: ProcessedCommandStatus;

  /**
   * Previously stored command result.
   * Returned when the same command is submitted again.
   */
  readonly result: Readonly<Record<string, unknown>> | null;

  /**
   * Failure information retained for auditing.
   */
  readonly errorCode: string | null;
  readonly errorMessage: string | null;

  readonly createdAt: Date;
  readonly completedAt: Date | null;
}

/**
 * Result returned by the command idempotency layer.
 */
export interface ProcessedCommandExecutionResult<TResult = unknown> {
  readonly commandId: string;
  readonly status: ProcessedCommandStatus;
  readonly duplicate: boolean;
  readonly result?: TResult;
  readonly errorCode?: string;
}