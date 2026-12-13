import {
  EventProcessingClaim,
} from "./event-processing.types";

import {
  MatchEventEnvelope,
  MatchEventType,
} from "./event.types";

export interface EventHandlerExecutionContext {
  readonly claim: EventProcessingClaim;
}

export interface MatchEventHandler<
  TPayload = Record<string, unknown>,
> {
  /**
   * Stable unique identifier for this handler.
   * Must remain unchanged across deployments.
   */
  readonly handlerKey: string;

  /**
   * Event types supported by this handler.
   */
  readonly eventTypes: readonly MatchEventType[];

  /**
   * Processes one event.
   *
   * Handlers must be idempotent because delivery is at-least-once.
   * State changes and event completion should share one transaction.
   */
  handle(
    event: MatchEventEnvelope<TPayload>,
    context: EventHandlerExecutionContext,
  ): Promise<void>;
}
