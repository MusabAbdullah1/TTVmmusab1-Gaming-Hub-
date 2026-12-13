
import { MatchRoundStatus } from "./engine.types";

/**
 * Immutable identity of a match round.
 */
export interface MatchRoundIdentity {
  readonly roundId: string;
  readonly matchId: string;
  readonly roundNumber: number;
}

/**
 * Server-authoritative round lifecycle.
 */
export interface MatchRoundLifecycle {
  readonly status: MatchRoundStatus;
  readonly startedAt: Date | null;
  readonly endsAt: Date | null;
  readonly endedAt: Date | null;
}

/**
 * Generic round representation.
 * Game-specific data remains inside metadata or Game Module state.
 */
export interface MatchRound {
  readonly identity: MatchRoundIdentity;
  readonly lifecycle: MatchRoundLifecycle;
  readonly metadata: Readonly<Record<string, unknown>> | null;
}

/**
 * Engine command to start a round.
 */
export interface RoundStartRequest {
  readonly matchId: string;
  readonly roundNumber: number;
  readonly endsAt?: Date | null;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

/**
 * Engine command to complete a round.
 */
export interface RoundCompletionRequest {
  readonly matchId: string;
  readonly roundId: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
}
