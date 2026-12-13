
import { TimerStatus, TimerType } from "./engine.types";

export interface MatchTimer {
  timerId: string;
  matchId: string;
  roundId: string | null;
  participantId: string | null;

  type: TimerType;
  status: TimerStatus;

  durationMs: number;
  startedAt: Date | null;
  endsAt: Date | null;

  pausedAt: Date | null;
  remainingMs: number | null;
}

export interface TimerStartRequest {
  matchId: string;
  type: TimerType;
  durationMs: number;
  roundId?: string | null;
  participantId?: string | null;
}

export interface TimerPauseRequest {
  timerId: string;
  matchId: string;
}

export interface TimerResumeRequest {
  timerId: string;
  matchId: string;
}

export interface TimerExtensionRequest {
  timerId: string;
  matchId: string;
  additionalMs: number;
}

export interface TimerExpiryEvent {
  timerId: string;
  matchId: string;
  roundId: string | null;
  participantId: string | null;
  type: TimerType;
  expiredAt: Date;
}
