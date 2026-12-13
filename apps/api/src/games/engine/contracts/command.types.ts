export enum EngineCommandType {
  CREATE_MATCH = "CREATE_MATCH",
  START_MATCH = "START_MATCH",
  CANCEL_MATCH = "CANCEL_MATCH",
  ABANDON_MATCH = "ABANDON_MATCH",

  JOIN_PARTICIPANT = "JOIN_PARTICIPANT",
  COMPLETE_PARTICIPANT = "COMPLETE_PARTICIPANT",
  DISCONNECT_PARTICIPANT = "DISCONNECT_PARTICIPANT",
  RECONNECT_PARTICIPANT = "RECONNECT_PARTICIPANT",

  START_ROUND = "START_ROUND",
  COMPLETE_ROUND = "COMPLETE_ROUND",
  SKIP_ROUND = "SKIP_ROUND",

  START_TIMER = "START_TIMER",
  PAUSE_TIMER = "PAUSE_TIMER",
  RESUME_TIMER = "RESUME_TIMER",
  EXTEND_TIMER = "EXTEND_TIMER",
  COMPLETE_TIMER = "COMPLETE_TIMER",
  CANCEL_TIMER = "CANCEL_TIMER",

  SUBMIT_RESULTS = "SUBMIT_RESULTS",
}

export interface EngineCommand<TPayload = unknown> {
  readonly commandId: string;
  readonly type: EngineCommandType;
  readonly matchId: string | null;
  readonly payload: Readonly<TPayload>;
  readonly issuedAt: Date;
}

export interface EngineCommandContext {
  readonly actorUserId: string | null;
  readonly actorGuestId: string | null;
  readonly isSystemCommand: boolean;
}