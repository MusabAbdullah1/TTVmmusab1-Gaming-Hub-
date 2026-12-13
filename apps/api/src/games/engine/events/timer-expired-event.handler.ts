
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import {
  TimerStatus as DbTimerStatus,
  Prisma,
} from "@hub/database";

import { randomUUID } from "node:crypto";

import { PrismaService } from "../../../database/prisma.service";
import { GameModuleRegistry } from "../game-module.registry";
import { GameModuleContextFactory } from "../game-module-context.factory";
import { OutboxService } from "../outbox.service";
import { EventProcessingService } from "../event-processing.service";
import { CompleteMatchService } from "../complete-match.service";
import { CancelMatchService } from "../cancel-match.service";

import {
  MatchEventEnvelope,
  MatchEventType,
} from "./event.types";

import {
  EventHandlerExecutionContext,
  MatchEventHandler,
} from "./event-handler.types";

import {
  MatchRoundStatus,
  MatchStatus,
  ParticipantStatus,
  ReconnectExpiryPolicy,
  TimerExpiryEvent,
  TimerType,
  GameModuleStateUpdate,
  GameResultProposal,
} from "../contracts";

interface TimerExpiredPayload {
  readonly timerId: string;
  readonly matchId: string;
  readonly roundId: string | null;
  readonly participantId: string | null;
  readonly type: string;
  readonly expiredAt: string;
}

interface NormalizedRoundResult {
  readonly participantId: string;
  readonly scoreDelta: number;
  readonly placement: number | null;
  readonly isWinner: boolean;
  readonly metadata?: Prisma.InputJsonValue;
}

const HANDLER_KEY = "engine.timer-expired.v1";

function isJsonObject(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function normalizeJson(
  value: unknown,
  description: string,
): Prisma.InputJsonValue {
  let serialized: string | undefined;

  try {
    serialized = JSON.stringify(value);
  } catch {
    throw new BadRequestException(
      `${description} must contain valid JSON data.`,
    );
  }

  if (serialized === undefined) {
    throw new BadRequestException(
      `${description} must contain valid JSON data.`,
    );
  }

  try {
    return JSON.parse(serialized) as Prisma.InputJsonValue;
  } catch {
    throw new BadRequestException(
      `${description} must contain valid JSON data.`,
    );
  }
}

function normalizeMetadata(
  value: unknown,
  description: string,
): Prisma.InputJsonValue | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (!isJsonObject(value)) {
    throw new BadRequestException(
      `${description} must be a JSON object.`,
    );
  }

  return normalizeJson(value, description);
}

function validateInt32(
  value: number,
  description: string,
): void {
  if (
    !Number.isInteger(value) ||
    value < -2_147_483_648 ||
    value > 2_147_483_647
  ) {
    throw new BadRequestException(
      `${description} must be a valid 32-bit integer.`,
    );
  }
}

function parsePayload(
  event: MatchEventEnvelope,
): {
  readonly payload: TimerExpiredPayload;
  readonly expiry: TimerExpiryEvent;
} {
  const payload = event.payload as Record<string, unknown>;

  if (
    typeof payload.timerId !== "string" ||
    !payload.timerId.trim() ||
    typeof payload.matchId !== "string" ||
    payload.matchId !== event.matchId ||
    !Object.values(TimerType).includes(
      payload.type as TimerType,
    ) ||
    typeof payload.expiredAt !== "string"
  ) {
    throw new BadRequestException(
      "Invalid timer expiration event payload.",
    );
  }

  for (const field of ["roundId", "participantId"] as const) {
    if (
      payload[field] !== null &&
      payload[field] !== undefined &&
      typeof payload[field] !== "string"
    ) {
      throw new BadRequestException(
        `Invalid ${field} in timer expiration payload.`,
      );
    }
  }

  const expiredAt = new Date(payload.expiredAt);

  if (
    Number.isNaN(expiredAt.getTime()) ||
    expiredAt.toISOString() !== payload.expiredAt
  ) {
    throw new BadRequestException(
      "Invalid timer expiration timestamp.",
    );
  }

  const normalized: TimerExpiredPayload = {
    timerId: payload.timerId,
    matchId: payload.matchId,
    roundId:
      typeof payload.roundId === "string"
        ? payload.roundId
        : null,
    participantId:
      typeof payload.participantId === "string"
        ? payload.participantId
        : null,
    type: payload.type as string,
    expiredAt: payload.expiredAt,
  };

  return {
    payload: normalized,
    expiry: {
      ...normalized,
      type: normalized.type as TimerType,
      expiredAt,
    },
  };
}

function validateRoundResults(
  proposal: {
    readonly roundId: string;
    readonly results: readonly {
      readonly participantId: string;
      readonly scoreDelta: number;
      readonly placement: number | null;
      readonly metadata?: Record<string, unknown>;
    }[];
    readonly metadata?: Record<string, unknown>;
  },
  participantIds: ReadonlySet<string>,
): NormalizedRoundResult[] {
  if (
    !proposal ||
    typeof proposal.roundId !== "string" ||
    !proposal.roundId.trim() ||
    !Array.isArray(proposal.results) ||
    proposal.results.length === 0
  ) {
    throw new BadRequestException(
      "Invalid round result proposal.",
    );
  }

  const received = new Set<string>();

  const prepared = proposal.results.map((result) => {
    if (
      !result ||
      typeof result.participantId !== "string" ||
      !result.participantId.trim() ||
      !participantIds.has(result.participantId) ||
      received.has(result.participantId)
    ) {
      throw new BadRequestException(
        "Round results contain an unknown or duplicated participant.",
      );
    }

    received.add(result.participantId);

    validateInt32(
      result.scoreDelta,
      "Round score delta",
    );

    if (result.placement !== null) {
      if (
        !Number.isSafeInteger(result.placement) ||
        result.placement < 1 ||
        result.placement > 2_147_483_647
      ) {
        throw new BadRequestException(
          "Round placement must be null or a positive 32-bit integer.",
        );
      }
    }

    return {
      participantId: result.participantId,
      scoreDelta: result.scoreDelta,
      placement: result.placement,
      metadata: normalizeMetadata(
        result.metadata,
        "Round participant metadata",
      ),
    };
  });

  const placements = Array.from(
    new Set(
      prepared
        .map((result) => result.placement)
        .filter((value): value is number => value !== null),
    ),
  ).sort((a, b) => a - b);

  for (let index = 0; index < placements.length; index += 1) {
    if (placements[index] !== index + 1) {
      throw new BadRequestException(
        "Round placements must use dense ranking starting at 1.",
      );
    }
  }

  const firstPlacement = placements[0] ?? null;

  return prepared.map((result) => ({
    ...result,
    isWinner:
      firstPlacement !== null &&
      result.placement === firstPlacement,
  }));
}

@Injectable()
export class TimerExpiredEventHandler
  implements MatchEventHandler<TimerExpiredPayload>
{
  readonly handlerKey = HANDLER_KEY;

  readonly eventTypes = [
    MatchEventType.TIMER_EXPIRED,
  ] as const;

  constructor(
    private readonly prisma: PrismaService,
    private readonly moduleRegistry: GameModuleRegistry,
    private readonly outboxService: OutboxService,
    private readonly eventProcessingService: EventProcessingService,
    private readonly completeMatchService: CompleteMatchService,
    private readonly cancelMatchService: CancelMatchService,
  ) {}

  async handle(
    event: MatchEventEnvelope<TimerExpiredPayload>,
    context: EventHandlerExecutionContext,
  ): Promise<void> {
    const { payload, expiry } = parsePayload(event);

    if (
      context.claim.eventId !== event.eventId ||
      context.claim.handlerKey !== this.handlerKey
    ) {
      throw new ConflictException(
        "Event processing claim does not match this handler.",
      );
    }

    await this.prisma.$transaction(
      async (tx) => {
        // Always lock the match before participant/timer rows.
        await tx.$queryRaw`
          SELECT "id"
          FROM "GameMatch"
          WHERE "id" = ${event.matchId}
          FOR UPDATE;
        `;

        const match = await tx.gameMatch.findUnique({
          where: { id: event.matchId },
          include: {
            game: true,
            participants: {
              orderBy: { joinedAt: "asc" },
            },
            rounds: {
              orderBy: { roundNumber: "asc" },
            },
          },
        });

        if (!match) {
          throw new NotFoundException(
            "Match for timer expiration was not found.",
          );
        }

        if (match.status !== MatchStatus.IN_PROGRESS) {
          await this.eventProcessingService.markProcessedInTransaction(
            tx,
            context.claim,
          );
          return;
        }

        const timer = await tx.matchTimer.findFirst({
          where: {
            timerId: payload.timerId,
            matchId: event.matchId,
          },
        });

        if (!timer) {
          throw new NotFoundException(
            "Expired timer record was not found.",
          );
        }

        if (
          timer.status !== DbTimerStatus.COMPLETED ||
          timer.type !== payload.type ||
          timer.roundId !== payload.roundId ||
          timer.participantId !== payload.participantId
        ) {
          throw new ConflictException(
            "Timer record does not match its expiration event.",
          );
        }

        if (
          timer.endsAt === null ||
          timer.endsAt.getTime() !== expiry.expiredAt.getTime()
        ) {
          throw new ConflictException(
            "Timer expiration timestamp does not match the scheduled deadline.",
          );
        }

        const gameModule = this.moduleRegistry.get(
          match.game.key,
          match.gameVersion,
        );

        if (
          gameModule.manifest.key !== match.game.key ||
          gameModule.manifest.version !== match.gameVersion ||
          gameModule.manifest.configVersion !== match.configVersion ||
          !gameModule.manifest.supportedTimers.includes(
            timer.type as TimerType,
          )
        ) {
          throw new ConflictException(
            "Game module configuration does not support this timer.",
          );
        }

        const settings =
          match.config === null
            ? {}
            : match.config;

        if (!isJsonObject(settings)) {
          throw new BadRequestException(
            "Match configuration must be a JSON object.",
          );
        }

        const gameContext = GameModuleContextFactory.create(
          match,
          settings,
        );

        const now = new Date();

        /*
         * RECONNECT_TIMER has its own lifecycle policy.
         * The match lock serializes this check with reconnect requests.
         */
        if (timer.type === TimerType.RECONNECT_TIMER) {
          if (!timer.participantId) {
            throw new ConflictException(
              "Reconnect timer does not reference a participant.",
            );
          }

          const participant = match.participants.find(
            (item) => item.id === timer.participantId,
          );

          if (!participant) {
            throw new ConflictException(
              "Reconnect timer participant does not belong to this match.",
            );
          }

          // Ignore events from an older reconnect cycle.
          if (
            participant.status !== ParticipantStatus.DISCONNECTED ||
            participant.reconnectExpiresAt === null ||
            participant.reconnectExpiresAt.getTime() > now.getTime() ||
            participant.reconnectExpiresAt.getTime() !== timer.endsAt.getTime()
          ) {
            await this.eventProcessingService.markProcessedInTransaction(
              tx,
              context.claim,
            );
            return;
          }

          const policy = gameModule.manifest.reconnectExpiryPolicy;

          if (policy === ReconnectExpiryPolicy.CANCEL_MATCH) {
            await this.cancelMatchService.cancelInTransaction(
              tx,
              match,
              "RECONNECT_GRACE_PERIOD_EXPIRED",
              "SYSTEM",
              now,
            );

            await this.eventProcessingService.markProcessedInTransaction(
              tx,
              context.claim,
            );
            return;
          }

          let stateUpdate: GameModuleStateUpdate;
          let finalResults: GameResultProposal | undefined;

          if (policy === ReconnectExpiryPolicy.FORFEIT) {
            const forfeitUpdate =
              await gameModule.onParticipantForfeited(
                gameContext,
                participant.id,
              );

            if (
              !forfeitUpdate ||
              !Object.prototype.hasOwnProperty.call(
                forfeitUpdate,
                "gameState",
              )
            ) {
              throw new BadRequestException(
                "Game module returned an invalid forfeiture update.",
              );
            }

            stateUpdate = forfeitUpdate;
            finalResults = forfeitUpdate.finalResults;

            if (finalResults !== undefined) {
              if (
                !finalResults ||
                !Array.isArray(finalResults.results) ||
                finalResults.results.length === 0
              ) {
                throw new BadRequestException(
                  "Game module returned invalid final results after forfeiture.",
                );
              }
            }
          } else if (policy === ReconnectExpiryPolicy.CONTINUE) {
            stateUpdate = await gameModule.handleTimerExpiry(
              gameContext,
              expiry,
            );
          } else {
            throw new ConflictException(
              "Game module has an unsupported reconnect expiry policy.",
            );
          }

          if (
            !stateUpdate ||
            !Object.prototype.hasOwnProperty.call(
              stateUpdate,
              "gameState",
            )
          ) {
            throw new BadRequestException(
              "Game module returned an invalid timer state update.",
            );
          }

          const normalizedGameState = normalizeJson(
            stateUpdate.gameState,
            "Game state",
          );

          if (policy === ReconnectExpiryPolicy.FORFEIT) {
            const withdrawn = await tx.matchParticipant.updateMany({
              where: {
                id: participant.id,
                matchId: event.matchId,
                status: ParticipantStatus.DISCONNECTED,
                reconnectExpiresAt: {
                  lte: now,
                },
              },
              data: {
                status: ParticipantStatus.WITHDRAWN,
                finishedAt: now,
                reconnectExpiresAt: null,
              },
            });

            if (withdrawn.count !== 1) {
              throw new ConflictException(
                "Participant connection state changed while applying forfeiture.",
              );
            }

            if (finalResults !== undefined) {
              // Reflect the just-persisted status in the snapshot
              // passed to the shared completion service.
              const completionMatch = {
                ...match,
                participants: match.participants.map((item) =>
                  item.id === participant.id
                    ? {
                        ...item,
                        status: ParticipantStatus.WITHDRAWN,
                        finishedAt: now,
                        reconnectExpiresAt: null,
                      }
                    : item,
                ),
              };

              await this.completeMatchService.completeInTransaction(
                tx,
                completionMatch,
                finalResults,
                now,
              );

              // Persist the final game state in the same transaction
              // and under the aggregate version created by completion.
              const finalStateUpdate = await tx.gameMatch.updateMany({
                where: {
                  id: event.matchId,
                  status: MatchStatus.COMPLETED,
                  aggregateVersion: match.aggregateVersion + 1,
                },
                data: {
                  gameState: normalizedGameState,
                },
              });

              if (finalStateUpdate.count !== 1) {
                throw new ConflictException(
                  "Final game state could not be saved with match completion.",
                );
              }

              await this.eventProcessingService.markProcessedInTransaction(
                tx,
                context.claim,
              );
              return;
            }
          }

          await this.persistStateUpdate(
            tx,
            event.matchId,
            match,
            stateUpdate,
            normalizedGameState,
            now,
            expiry,
            payload,
            context,
          );

          return;
        }

        // All other timer types retain their normal game-module flow.
        const stateUpdate = await gameModule.handleTimerExpiry(
          gameContext,
          expiry,
        );

        if (
          !stateUpdate ||
          !Object.prototype.hasOwnProperty.call(
            stateUpdate,
            "gameState",
          )
        ) {
          throw new BadRequestException(
            "Game module returned an invalid timer state update.",
          );
        }

        const normalizedGameState = normalizeJson(
          stateUpdate.gameState,
          "Game state",
        );

        await this.persistStateUpdate(
          tx,
          event.matchId,
          match,
          stateUpdate,
          normalizedGameState,
          now,
          expiry,
          payload,
          context,
        );
      },
      {
        maxWait: 5_000,
        timeout: 25_000,
      },
    );
  }

  private async persistStateUpdate(
    tx: Prisma.TransactionClient,
    matchId: string,
    match: {
      readonly aggregateVersion: number;
      readonly participants: readonly {
        readonly id: string;
        readonly finalScore: number;
      }[];
      readonly rounds: readonly {
        readonly id: string;
        readonly roundNumber: number;
        readonly status: string;
        readonly metadata: Prisma.JsonValue | null;
      }[];
    },
    stateUpdate: GameModuleStateUpdate,
    normalizedGameState: Prisma.InputJsonValue,
    now: Date,
    expiry: TimerExpiryEvent,
    payload: TimerExpiredPayload,
    context: EventHandlerExecutionContext,
  ): Promise<void> {
    const nextAggregateVersion = match.aggregateVersion + 1;

    let roundEventPayload:
      | Record<string, unknown>
      | undefined;

    if (stateUpdate.roundResult) {
      const proposal = stateUpdate.roundResult;

      if (
        payload.roundId !== null &&
        proposal.roundId !== payload.roundId
      ) {
        throw new BadRequestException(
          "Round result does not match the expired timer round.",
        );
      }

      const round = match.rounds.find(
        (item) => item.id === proposal.roundId,
      );

      if (
        !round ||
        round.status !== MatchRoundStatus.IN_PROGRESS
      ) {
        throw new ConflictException(
          "Round result references a round that is not in progress.",
        );
      }

      const participantIds = new Set(
        match.participants.map(
          (participant) => participant.id,
        ),
      );

      const results = validateRoundResults(
        proposal,
        participantIds,
      );

      const roundMetadata = normalizeMetadata(
        proposal.metadata,
        "Round metadata",
      );

      for (const result of results) {
        const participant = match.participants.find(
          (item) => item.id === result.participantId,
        );

        if (!participant) {
          throw new BadRequestException(
            "Round result participant was not found.",
          );
        }

        const nextScore =
          participant.finalScore + result.scoreDelta;

        validateInt32(
          nextScore,
          "Updated participant score",
        );

        const updated = await tx.matchParticipant.updateMany({
          where: {
            id: participant.id,
            matchId,
            finalScore: participant.finalScore,
          },
          data: {
            finalScore: nextScore,
          },
        });

        if (updated.count !== 1) {
          throw new ConflictException(
            "Participant score changed while recording round results.",
          );
        }
      }

      await tx.matchRoundResult.createMany({
        data: results.map((result) => ({
          roundId: round.id,
          matchId,
          participantId: result.participantId,
          scoreDelta: result.scoreDelta,
          placement: result.placement,
          isWinner: result.isWinner,
          completedAt: now,
          ...(result.metadata !== undefined
            ? { metadata: result.metadata }
            : {}),
        })),
      });

      const roundUpdate = await tx.matchRound.updateMany({
        where: {
          id: round.id,
          matchId,
          status: MatchRoundStatus.IN_PROGRESS,
        },
        data: {
          status: MatchRoundStatus.COMPLETED,
          endsAt: null,
          endedAt: now,
          ...(roundMetadata !== undefined
            ? {
                metadata: normalizeJson(
                  {
                    ...(isJsonObject(round.metadata)
                      ? round.metadata
                      : {}),
                    ...(isJsonObject(roundMetadata)
                      ? roundMetadata
                      : {}),
                  },
                  "Round metadata",
                ),
              }
            : {}),
        },
      });

      if (roundUpdate.count !== 1) {
        throw new ConflictException(
          "Round lifecycle changed while recording results.",
        );
      }

      roundEventPayload = {
        roundId: round.id,
        roundNumber: round.roundNumber,
        completedAt: now.toISOString(),
        results: results.map((result) => ({
          participantId: result.participantId,
          scoreDelta: result.scoreDelta,
          placement: result.placement,
          isWinner: result.isWinner,
        })),
      };
    }

    const matchUpdate = await tx.gameMatch.updateMany({
      where: {
        id: matchId,
        status: MatchStatus.IN_PROGRESS,
        aggregateVersion: match.aggregateVersion,
      },
      data: {
        gameState: normalizedGameState,
        aggregateVersion: {
          increment: 1,
        },
      },
    });

    if (matchUpdate.count !== 1) {
      throw new ConflictException(
        "Match state changed while handling timer expiration.",
      );
    }

    if (roundEventPayload) {
      await this.outboxService.enqueue(tx, {
        eventId: randomUUID(),
        eventVersion: 1,
        aggregateVersion: nextAggregateVersion,
        occurredAt: now,
        matchId,
        type: MatchEventType.ROUND_ENDED,
        payload: roundEventPayload,
      });
    }

    await this.eventProcessingService.markProcessedInTransaction(
      tx,
      context.claim,
    );
  }
}
