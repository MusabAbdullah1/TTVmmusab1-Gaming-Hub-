
/**
 * Shared, game-agnostic types for the Gaming Hub engine.
 * This file must not contain rules or state specific to any game.
 */

export enum MatchStatus {
  CREATED = "CREATED",
  IN_PROGRESS = "IN_PROGRESS",
  COMPLETED = "COMPLETED",
  CANCELLED = "CANCELLED",
  ABANDONED = "ABANDONED",
}

export enum MatchRoundStatus {
  PENDING = "PENDING",
  IN_PROGRESS = "IN_PROGRESS",
  COMPLETED = "COMPLETED",
  SKIPPED = "SKIPPED",
}

export enum ParticipantType {
  ACCOUNT = "ACCOUNT",
  GUEST = "GUEST",
}

export enum ParticipantStatus {
  ACTIVE = "ACTIVE",
  COMPLETED = "COMPLETED",
  WITHDRAWN = "WITHDRAWN",
  DISCONNECTED = "DISCONNECTED",
  CANCELLED = "CANCELLED",
}

export enum MatchOutcome {
  WIN = "WIN",
  LOSS = "LOSS",
  DRAW = "DRAW",
}

export enum ReconnectExpiryPolicy {
  CONTINUE = "CONTINUE",
  FORFEIT = "FORFEIT",
  CANCEL_MATCH = "CANCEL_MATCH",
}

export enum TimerType {
  MATCH_TIMER = "MATCH_TIMER",
  ROUND_TIMER = "ROUND_TIMER",
  PLAYER_TIMER = "PLAYER_TIMER",
  RECONNECT_TIMER = "RECONNECT_TIMER",
  CUSTOM_TIMER = "CUSTOM_TIMER",
}

export enum ResultSource {
  GAME_MODULE = "GAME_MODULE",
  SYSTEM = "SYSTEM",
  ADMIN_CORRECTION = "ADMIN_CORRECTION",
}

export enum TimerStatus {
  SCHEDULED = "SCHEDULED",
  RUNNING = "RUNNING",
  PAUSED = "PAUSED",
  COMPLETED = "COMPLETED",
  CANCELLED = "CANCELLED",
}