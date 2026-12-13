
import { MatchStatus } from "./engine.types";
import { ParticipantJoinRequest } from "./participant.types";

/**
 * Immutable identity and configuration snapshots for a match.
 */
export interface MatchIdentity {
  readonly matchId: string;
  readonly gameId: string;
  readonly gameKey: string;
  readonly gameVersion: string;
  readonly roomId: string | null;
}

export interface MatchConfigSnapshot {
  readonly gameVersion: string;
  readonly configVersion: string;
  readonly settings: Readonly<Record<string, unknown>>;
  readonly createdAt: Date;
}

export interface MatchLifecycle {
  readonly status: MatchStatus;
  readonly createdAt: Date;
  readonly startedAt: Date | null;
  readonly endedAt: Date | null;
}

export interface MatchContext {
  readonly identity: MatchIdentity;
  readonly config: MatchConfigSnapshot;
  readonly lifecycle: MatchLifecycle;
}

/**
 * Request to create a match.
 * The Engine resolves gameId and version from its trusted registry.
 */
export interface MatchCreationRequest {
  readonly gameKey: string;
  readonly roomId?: string | null;
  readonly settings: Readonly<Record<string, unknown>>;
  readonly participants: readonly ParticipantJoinRequest[];
}
