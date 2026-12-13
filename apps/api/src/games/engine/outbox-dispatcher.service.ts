
import {
  Injectable,
  Logger,
} from "@nestjs/common";

import { OutboxEvent as DbOutboxEvent } from "@hub/database";

import { EventProcessingService } from "./event-processing.service";
import { OutboxService } from "./outbox.service";

import { EventHandlerRegistry } from "./events/event-handler.registry";
import {
  MatchEventEnvelope,
  MatchEventType,
} from "./events/event.types";
import {
  OutboxProcessingResult,
  OutboxRetryPolicy,
} from "./events/outbox.types";

const OUTBOX_LOCK_DURATION_MS = 30_000;
const HANDLER_LOCK_DURATION_MS = 30_000;
const HANDLER_MAX_ATTEMPTS = 5;

const PERMANENT_FAILURE_POLICY: OutboxRetryPolicy = {
  maxAttempts: 1,
  initialDelayMs: 0,
  maxDelayMs: 0,
  backoffMultiplier: 1,
};

class PermanentHandlerFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermanentHandlerFailure";
  }
}

@Injectable()
export class OutboxDispatcherService {
  private readonly logger = new Logger(
    OutboxDispatcherService.name,
  );

  constructor(
    private readonly outboxService: OutboxService,
    private readonly eventProcessingService: EventProcessingService,
    private readonly handlerRegistry: EventHandlerRegistry,
  ) {}

  async dispatchBatch(
    limit = 20,
  ): Promise<OutboxProcessingResult[]> {
    const supportedEventTypes = [
      ...new Set(
        this.handlerRegistry
          .getAll()
          .flatMap((handler) => handler.eventTypes),
      ),
    ];

    if (supportedEventTypes.length === 0) {
      return [];
    }

    const events = await this.outboxService.claimBatch(
      limit,
      OUTBOX_LOCK_DURATION_MS,
      supportedEventTypes,
    );

    const results: OutboxProcessingResult[] = [];

    for (const event of events) {
      try {
        const result = await this.dispatchEvent(event);
        results.push(result);
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : "Unknown outbox dispatch error";

        this.logger.error(
          `Failed to dispatch event ${event.eventId}: ${message}`,
        );

        if (!event.lockedAt) {
          results.push({
            eventId: event.eventId,
            success: false,
            processedAt: null,
            error: message,
          });
          continue;
        }

        try {
          const result =
            await this.outboxService.markFailedOrRetry(
              event.eventId,
              event.lockedAt,
              error,
              error instanceof PermanentHandlerFailure
                ? PERMANENT_FAILURE_POLICY
                : undefined,
              OUTBOX_LOCK_DURATION_MS,
            );

          results.push(result);
        } catch (recordError) {
          const recordMessage =
            recordError instanceof Error
              ? recordError.message
              : "Unknown failure recording error";

          this.logger.error(
            `Could not record failure for event ${event.eventId}: ${recordMessage}`,
          );

          results.push({
            eventId: event.eventId,
            success: false,
            processedAt: null,
            error: recordMessage,
          });
        }
      }
    }

    return results;
  }

  private async dispatchEvent(
    event: DbOutboxEvent,
  ): Promise<OutboxProcessingResult> {
    if (!event.lockedAt) {
      throw new Error(
        "Claimed outbox event is missing its lock token.",
      );
    }

    const envelope = this.toEnvelope(event);

    const handlers = this.handlerRegistry.getByEventType(
      envelope.type,
    );

    if (handlers.length === 0) {
      throw new PermanentHandlerFailure(
        `No registered handlers for event type ${envelope.type}.`,
      );
    }

    for (const handler of handlers) {
      const claim = await this.eventProcessingService.claim(
        envelope.eventId,
        handler.handlerKey,
        HANDLER_LOCK_DURATION_MS,
        HANDLER_MAX_ATTEMPTS,
      );

      switch (claim.status) {
        case "ALREADY_PROCESSED":
          continue;

        case "BUSY":
          throw new Error(
            `Handler ${handler.handlerKey} is currently processing event ${envelope.eventId}.`,
          );

        case "EXHAUSTED":
          throw new PermanentHandlerFailure(
            `Handler ${handler.handlerKey} exhausted its attempts for event ${envelope.eventId}. Last error: ${claim.lastError ?? "No error recorded"}.`,
          );

        case "CLAIMED":
          try {
            await handler.handle(envelope, { claim: claim.claim });

            await this.eventProcessingService.markProcessed(
              claim.claim,
            );
          } catch (error) {
            try {
              await this.eventProcessingService.markFailed(
                claim.claim,
                error,
              );
            } catch (recordError) {
              this.logger.error(
                `Could not record handler failure for ${handler.handlerKey}: ${
                  recordError instanceof Error
                    ? recordError.message
                    : "Unknown error"
                }`,
              );
            }

            throw error;
          }

          break;
      }
    }

    return this.outboxService.markProcessed(
      event.eventId,
      event.lockedAt,
      OUTBOX_LOCK_DURATION_MS,
    );
  }

  private toEnvelope(
    event: DbOutboxEvent,
  ): MatchEventEnvelope {
    if (
      !Object.values(MatchEventType).includes(
        event.type as MatchEventType,
      )
    ) {
      throw new PermanentHandlerFailure(
        `Unsupported event type: ${event.type}.`,
      );
    }

    if (
      typeof event.payload !== "object" ||
      event.payload === null ||
      Array.isArray(event.payload)
    ) {
      throw new PermanentHandlerFailure(
        `Invalid payload for event ${event.eventId}.`,
      );
    }

    return {
      eventId: event.eventId,
      eventVersion: event.eventVersion,
      aggregateVersion: event.aggregateVersion,
      occurredAt: event.occurredAt,
      matchId: event.matchId,
      type: event.type as MatchEventType,
      payload: event.payload as Record<string, unknown>,
    };
  }
}

