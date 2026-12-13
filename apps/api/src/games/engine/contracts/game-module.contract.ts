import {
  ReconnectExpiryPolicy,
  TimerType,
} from "./engine.types";

import { MatchContext } from "./match.types";
import { MatchParticipant } from "./participant.types";
import { MatchRound } from "./round.types";
import {
  GameResultProposal,
  RoundResultProposal,
} from "./result.types";
import { TimerExpiryEvent } from "./timer.types";

/**
 * Recursively prevents a Game Module from mutating
 * engine-owned context through TypeScript references.
 */
export type DeepReadonly<T> =
  T extends (...args: never[]) => unknown
    ? T
    : T extends Date
      ? Readonly<T>
      : T extends readonly (infer U)[]
        ? readonly DeepReadonly<U>[]
        : T extends object
          ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
          : T;

/**
 * Public metadata describing an independently versioned game module.
 */
export interface GameModuleManifest {
  readonly key: string;
  readonly name: string;
  readonly version: string;
  readonly configVersion: string;

  readonly minPlayers: number;
  readonly maxPlayers: number;

  /**
   * Defaults to 60 seconds when omitted.
   */
  readonly reconnectGracePeriodMs?: number;

  readonly reconnectExpiryPolicy: ReconnectExpiryPolicy;

  readonly supportedTimers: readonly TimerType[];
  readonly supportsRecovery: boolean;
}

/**
 * Read-only context provided by the engine to a game module.
 */
export interface GameModuleContext {
  readonly match: DeepReadonly<MatchContext>;
  readonly participants: readonly DeepReadonly<MatchParticipant>[];
  readonly rounds: readonly DeepReadonly<MatchRound>[];

  readonly gameState: DeepReadonly<unknown>;
}

/**
 * Standard validation response.
 */
export interface GameModuleValidation {
  readonly valid: boolean;
  readonly reason?: string;
  readonly code?: string;
}

/**
 * A proposed game-state update.
 * The Engine remains responsible for validating and persisting it.
 */
export interface GameModuleStateUpdate {
  readonly gameState: unknown;
  readonly roundResult?: RoundResultProposal;
}

/**
 * Initial state proposed for a new round.
 * The duration is optional; the Engine owns the authoritative clock.
 */
export interface GameModuleRoundStartProposal {
  readonly gameState: unknown;
  readonly durationMs?: number;
  readonly metadata?: Record<string, unknown>;
}

/**
 * State and result proposed when completing a round.
 * The Engine validates and persists the proposal.
 */
export interface GameModuleRoundCompletionProposal {
  readonly gameState: unknown;
  readonly roundResult: RoundResultProposal;
}

/**
 * State proposed when skipping a round.
 * The Engine owns the skip transition and persistence.
 */
export interface GameModuleRoundSkipProposal {
  readonly gameState: unknown;
  readonly metadata?: Record<string, unknown>;
}

/**
 * State and optional final results proposed after a participant forfeits.
 */
export interface GameModuleForfeitUpdate extends GameModuleStateUpdate {
  readonly finalResults?: GameResultProposal;
}

/**
 * Recovery response returned by the game module.
 */
export interface GameModuleRecoveryResult {
  readonly canResume: boolean;
  readonly gameState?: unknown;
  readonly reason?: string;
}

/**
 * Game modules define game rules and propose state/results.
 * They cannot persist results or control engine idempotency.
 */
export interface GameModule {
  readonly manifest: GameModuleManifest;

  /**
   * Validates game-specific settings before a match is created.
   */
  validateConfig(
    settings: DeepReadonly<Readonly<Record<string, unknown>>>,
  ): Promise<GameModuleValidation>;

  validateStart(
    context: GameModuleContext,
  ): Promise<GameModuleValidation>;

  createInitialState(
    context: GameModuleContext,
  ): Promise<unknown>;

  /**
   * Validates whether the requested round can start.
   */
  validateRoundStart(
    context: GameModuleContext,
    roundNumber: number,
  ): Promise<GameModuleValidation>;

  /**
   * Proposes the initial game state and optional duration for a round.
   */
  createRoundInitialState(
    context: GameModuleContext,
    roundNumber: number,
  ): Promise<GameModuleRoundStartProposal>;

  /**
   * Validates whether an in-progress round can be completed.
   */
  validateRoundCompletion(
    context: GameModuleContext,
    roundId: string,
  ): Promise<GameModuleValidation>;

  /**
   * Proposes the game state and result for a completed round.
   */
  completeRound(
    context: GameModuleContext,
    roundId: string,
  ): Promise<GameModuleRoundCompletionProposal>;

  /**
   * Validates whether an in-progress round can be skipped.
   */
  validateRoundSkip(
    context: GameModuleContext,
    roundId: string,
  ): Promise<GameModuleValidation>;

  /**
   * Proposes the game-state update when a round is skipped.
   */
  handleRoundSkip(
    context: GameModuleContext,
    roundId: string,
  ): Promise<GameModuleRoundSkipProposal>;

  onParticipantDisconnected(
    context: GameModuleContext,
    participantId: string,
  ): Promise<GameModuleStateUpdate>;

  onParticipantReconnected(
    context: GameModuleContext,
    participantId: string,
  ): Promise<GameModuleStateUpdate>;

  onParticipantForfeited(
    context: GameModuleContext,
    participantId: string,
  ): Promise<GameModuleForfeitUpdate>;

  handleTimerExpiry(
    context: GameModuleContext,
    event: TimerExpiryEvent,
  ): Promise<GameModuleStateUpdate>;

  getFinalResults(
    context: GameModuleContext,
  ): Promise<GameResultProposal>;

  restoreState(
    context: GameModuleContext,
    savedState: unknown,
  ): Promise<GameModuleRecoveryResult>;
}
