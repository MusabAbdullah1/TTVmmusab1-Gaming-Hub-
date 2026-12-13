
import {
  ParticipantStatus,
  ParticipantType,
} from "./engine.types";

export interface MatchParticipantIdentity {
  participantId: string;
  matchId: string;
  type: ParticipantType;

  userId: string | null;
  guestId: string | null;

  displayName: string;
}

export interface MatchParticipantState {
  status: ParticipantStatus;
  joinedAt: Date;
  finishedAt: Date | null;

  disconnectedAt: Date | null;
  reconnectExpiresAt: Date | null;
}

export interface MatchParticipantScore {
  finalScore: number | null;
  placement: number | null;
}

export interface MatchParticipant {
  identity: MatchParticipantIdentity;
  state: MatchParticipantState;
  score: MatchParticipantScore;
}

export type ParticipantJoinRequest =
  | {
      type: ParticipantType.ACCOUNT;
      userId: string;
      guestId?: never;
      displayName: string;
    }
  | {
      type: ParticipantType.GUEST;
      guestId: string;
      userId?: never;
      displayName: string;
    };

export interface ParticipantConnectionState {
  participantId: string;
  connected: boolean;
  changedAt: Date;
}
