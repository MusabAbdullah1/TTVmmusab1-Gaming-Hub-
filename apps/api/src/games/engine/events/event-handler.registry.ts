import {
  Inject,
  Injectable,
} from "@nestjs/common";

import {
  MatchEventType,
} from "./event.types";

import {
  MatchEventHandler,
} from "./event-handler.types";

export const MATCH_EVENT_HANDLERS = Symbol(
  "MATCH_EVENT_HANDLERS",
);

@Injectable()
export class EventHandlerRegistry {
  private readonly handlersByKey = new Map<
    string,
    MatchEventHandler
  >();

  private readonly handlersByType = new Map<
    MatchEventType,
    MatchEventHandler[]
  >();

  constructor(
    @Inject(MATCH_EVENT_HANDLERS)
    handlers: readonly MatchEventHandler[],
  ) {
    for (const handler of handlers) {
      const key = handler.handlerKey?.trim();

      if (!key) {
        throw new Error(
          "Event handler must define a valid handlerKey.",
        );
      }

      if (this.handlersByKey.has(key)) {
        throw new Error(
          `Duplicate event handler registration: ${key}`,
        );
      }

      if (
        !Array.isArray(handler.eventTypes) ||
        handler.eventTypes.length === 0
      ) {
        throw new Error(
          `Event handler ${key} must support at least one event type.`,
        );
      }

      const uniqueTypes = new Set(handler.eventTypes);

      if (uniqueTypes.size !== handler.eventTypes.length) {
        throw new Error(
          `Event handler ${key} contains duplicate event types.`,
        );
      }

      this.handlersByKey.set(key, handler);

      for (const eventType of uniqueTypes) {
        if (
          !Object.values(MatchEventType).includes(eventType)
        ) {
          throw new Error(
            `Event handler ${key} declares an unsupported event type.`,
          );
        }

        const registered =
          this.handlersByType.get(eventType) ?? [];

        registered.push(handler);
        this.handlersByType.set(eventType, registered);
      }
    }
  }

  get(handlerKey: string): MatchEventHandler | undefined {
    return this.handlersByKey.get(handlerKey);
  }

  getByEventType(
    eventType: MatchEventType,
  ): readonly MatchEventHandler[] {
    return [
      ...(this.handlersByType.get(eventType) ?? []),
    ];
  }

  getAll(): readonly MatchEventHandler[] {
    return Array.from(this.handlersByKey.values());
  }
}