
import { MatchOutcome, ResultSource } from "./engine.types";

/**
 * A Game Module proposes scores and placements.
 * The Engine validates the proposal and determines outcomes.
 */
export interface GameParticipantResultProposal {
  participantId: string;
  score: number;
  placement: number;
  metadata?: Record<string, unknown>;
}

export interface GameResultProposal {
  results: GameParticipantResultProposal[];
  metadata?: Record<string, unknown>;
}

/**
 * Round result proposed by a Game Module.
 */
export interface RoundParticipantResult {
  participantId: string;
  scoreDelta: number;
  placement: number | null;
  metadata?: Record<string, unknown>;
}

export interface RoundResultProposal {
  roundId: string;
  results: RoundParticipantResult[];
  metadata?: Record<string, unknown>;
}

/**
 * A validated result produced internally by the Engine.
 */
export interface ValidatedMatchParticipantResult {
  participantId: string;
  score: number;
  placement: number;
  outcome: MatchOutcome;
  metadata?: Record<string, unknown>;
}

/**
 * Internal engine command after result validation.
 */
export interface MatchResultSubmission {
  matchId: string;
  results: ValidatedMatchParticipantResult[];
  source: ResultSource;
  idempotencyKey: string;
  metadata?: Record<string, unknown>;
}

/**
 * Canonical result after successful persistence.
 */
export interface PersistedMatchResult {
  matchId: string;
  participantId: string;
  score: number;
  placement: number;
  outcome: MatchOutcome;
  recordedAt: Date;
}

/**
 * Administrative correction request.
 * The Engine retrieves the previous result and records
 * both old and new values in the audit history.
 */
export interface ResultCorrectionRequest {
  matchId: string;
  reason: string;
  requestedBy: string;
  correctedResults: GameParticipantResultProposal[];
}
