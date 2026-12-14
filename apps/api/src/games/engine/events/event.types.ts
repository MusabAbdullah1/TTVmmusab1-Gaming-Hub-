export enum MatchEventType {
  MATCH_CREATED = "match.created",
  MATCH_STARTED = "match.started",
  MATCH_COMPLETED = "match.completed",
  MATCH_CANCELLED = "match.cancelled",
  MATCH_ABANDONED = "match.abandoned",

  ROUND_STARTED = "round.started",
  ROUND_ENDED = "round.ended",
  ROUND_SKIPPED = "round.skipped",

  PARTICIPANT_JOINED = "participant.joined",
  PARTICIPANT_DISCONNECTED = "participant.disconnected",
  PARTICIPANT_RECONNECTED = "participant.reconnected",

  RESULT_RECORDED = "result.recorded",
  TIMER_EXPIRED = "timer.expired",
}

export interface MatchEventEnvelope<TPayload = Record<string, unknown>> {
  readonly eventId: string;
  readonly eventVersion: number;
  readonly aggregateVersion: number;
  readonly occurredAt: Date;
  readonly matchId: string;
  readonly type: MatchEventType;
  readonly payload: Readonly<TPayload>;
}
