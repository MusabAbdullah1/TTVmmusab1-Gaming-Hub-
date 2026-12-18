
import {
  BadRequestException,
  ConflictException,
  Injectable,
  HttpStatus,
} from "@nestjs/common";

import { ApiMessageException } from "../../common/i18n/api-message.exception";

import { Prisma } from "@hub/database";
import { randomUUID } from "node:crypto";

import { PrismaService } from "../../database/prisma.service";
import { EngineCommandService } from "./engine-command.service";
import { GameModuleRegistry } from "./game-module.registry";
import { OutboxService } from "./outbox.service";
import { MatchTimerLifecycleService } from "./match-timer-lifecycle.service";
import { GameModuleContextFactory } from "./game-module-context.factory";
import { MatchEventType } from "./events/event.types";

import {
  EngineCommand,
  EngineCommandContext,
  EngineCommandType,
  MatchOutcome,
  MatchStatus,
  ParticipantStatus,
  ResultSource,
  GameResultProposal,
} from "./contracts";

interface CompleteMatchPayload {
  readonly matchId: string;
}

type MatchForCompletion = Prisma.GameMatchGetPayload<{
  include: {
    game: true;
    participants: true;
    rounds: true;
  };
}>;

interface NormalizedResult {
  readonly participantId: string;
  readonly score: number;
  readonly placement: number;
  readonly outcome: MatchOutcome;
  readonly metadata?: Prisma.InputJsonValue;
}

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

function validateScore(score: number): void {
  if (
    !Number.isInteger(score) ||
    score < -2_147_483_648 ||
    score > 2_147_483_647
  ) {
    throw new ApiMessageException("MATCH_PARTICIPANT_SCORE_INVALID", HttpStatus.BAD_REQUEST);
  }
}

function validatePlacement(placement: number): void {
  if (
    !Number.isSafeInteger(placement) ||
    placement < 1 ||
    placement > 2_147_483_647
  ) {
    throw new ApiMessageException("MATCH_PARTICIPANT_PLACEMENT_INVALID", HttpStatus.BAD_REQUEST);
  }
}

function validateAndNormalizeResults(
  proposal: GameResultProposal,
  participantIds: readonly string[],
): NormalizedResult[] {
  if (
    !proposal ||
    !Array.isArray(proposal.results) ||
    proposal.results.length !== participantIds.length
  ) {
    throw new ApiMessageException("MATCH_RESULTS_COUNT_INVALID", HttpStatus.BAD_REQUEST);
  }

  const expectedIds = new Set(participantIds);
  const receivedIds = new Set<string>();

  const prepared = proposal.results.map((result) => {
    if (
      !result ||
      typeof result.participantId !== "string" ||
      !result.participantId.trim()
    ) {
      throw new ApiMessageException("MATCH_RESULT_PARTICIPANT_INVALID", HttpStatus.BAD_REQUEST);
    }

    if (
      !expectedIds.has(result.participantId) ||
      receivedIds.has(result.participantId)
    ) {
      throw new ApiMessageException("MATCH_RESULT_PARTICIPANT_DUPLICATED", HttpStatus.BAD_REQUEST);
    }

    receivedIds.add(result.participantId);

    validateScore(result.score);
    validatePlacement(result.placement);

    return {
      participantId: result.participantId,
      score: result.score,
      placement: result.placement,
      metadata: normalizeMetadata(
        result.metadata,
        "Participant result metadata",
      ),
    };
  });

  if (receivedIds.size !== expectedIds.size) {
    throw new ApiMessageException("MATCH_RESULTS_PARTICIPANTS_MISSING", HttpStatus.BAD_REQUEST);
  }

  const placements = Array.from(
    new Set(prepared.map((result) => result.placement)),
  ).sort((a, b) => a - b);

  for (let index = 0; index < placements.length; index += 1) {
    if (placements[index] !== index + 1) {
      throw new ApiMessageException("MATCH_PLACEMENTS_DENSE_RANKING_REQUIRED", HttpStatus.BAD_REQUEST);
    }
  }

  const firstPlaceCount = prepared.filter(
    (result) => result.placement === 1,
  ).length;

  return prepared.map((result) => ({
    ...result,
    outcome:
      result.placement === 1
        ? firstPlaceCount > 1
          ? MatchOutcome.DRAW
          : MatchOutcome.WIN
        : MatchOutcome.LOSS,
  }));
}

@Injectable()
export class CompleteMatchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commandService: EngineCommandService,
    private readonly moduleRegistry: GameModuleRegistry,
    private readonly outboxService: OutboxService,
    private readonly timerLifecycle: MatchTimerLifecycleService,
  ) {}

  async complete(
    matchId: string,
    commandId: string,
  ) {
    if (!matchId?.trim()) {
      throw new ApiMessageException("MATCH_ID_REQUIRED", HttpStatus.BAD_REQUEST);
    }

    if (!commandId?.trim()) {
      throw new ApiMessageException("COMMAND_ID_REQUIRED", HttpStatus.BAD_REQUEST);
    }

    const command: EngineCommand<CompleteMatchPayload> = {
      commandId,
      type: EngineCommandType.SUBMIT_RESULTS,
      matchId,
      payload: { matchId },
      issuedAt: new Date(),
    };

    const commandContext: EngineCommandContext = {
      actorUserId: null,
      actorGuestId: null,
      isSystemCommand: true,
    };

    return this.commandService.execute(
      command,
      commandContext,
      async (tx) => {
        await tx.$queryRaw`
          SELECT "id"
          FROM "GameMatch"
          WHERE "id" = ${matchId}
          FOR UPDATE;
        `;

        const match = await tx.gameMatch.findUnique({
          where: { id: matchId },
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
          throw new ApiMessageException("MATCH_NOT_FOUND", HttpStatus.NOT_FOUND);
        }

        if (match.status !== MatchStatus.IN_PROGRESS) {
          throw new ApiMessageException("MATCH_NOT_IN_PROGRESS_FOR_COMPLETION", HttpStatus.CONFLICT);
        }

        if (match.participants.length === 0) {
          throw new ApiMessageException("MATCH_REQUIRES_PARTICIPANTS", HttpStatus.BAD_REQUEST);
        }

        if (!match.game.enabled) {
          throw new ApiMessageException("GAME_MODULE_DISABLED", HttpStatus.CONFLICT);
        }

        const gameModule = this.moduleRegistry.get(
          match.game.key,
          match.gameVersion,
        );

        const manifest = gameModule.manifest;

        if (
          manifest.key !== match.game.key ||
          manifest.version !== match.gameVersion ||
          manifest.configVersion !== match.configVersion
        ) {
          throw new ApiMessageException("GAME_MODULE_VERSION_MISMATCH", HttpStatus.CONFLICT);
        }

        if (
          match.participants.length < manifest.minPlayers ||
          match.participants.length > manifest.maxPlayers
        ) {
          throw new ApiMessageException("PARTICIPANT_COUNT_GAME_REQUIREMENTS", HttpStatus.BAD_REQUEST);
        }

        const settings =
          match.config === null
            ? {}
            : match.config;

        if (!isJsonObject(settings)) {
          throw new ApiMessageException("MATCH_CONFIGURATION_INVALID", HttpStatus.BAD_REQUEST);
        }

        const context = GameModuleContextFactory.create(
          match,
          settings,
        );

        const proposal = await gameModule.getFinalResults(context);

        const completion = await this.completeInTransaction(
          tx,
          match,
          proposal,
        );

        await tx.processedCommand.update({
          where: { commandId },
          data: { matchId: match.id },
        });

        return completion;
      },
    );
  }

  /**
   * Completes a match using an existing transaction.
   *
   * This method deliberately does not update ProcessedCommand.
   * The caller owns command/event idempotency.
   */
  async completeInTransaction(
    tx: Prisma.TransactionClient,
    match: MatchForCompletion,
    proposal: GameResultProposal,
    completedAt = new Date(),
  ) {
    if (match.status !== MatchStatus.IN_PROGRESS) {
      throw new ApiMessageException("MATCH_NOT_IN_PROGRESS_FOR_COMPLETION", HttpStatus.CONFLICT);
    }

    if (match.participants.length === 0) {
      throw new ApiMessageException("MATCH_REQUIRES_PARTICIPANTS", HttpStatus.BAD_REQUEST);
    }

    const normalizedResults = validateAndNormalizeResults(
      proposal,
      match.participants.map((participant) => participant.id),
    );

    const matchMetadata = normalizeMetadata(
      proposal.metadata,
      "Match result metadata",
    );

    await this.timerLifecycle.cancelActiveTimers(
      tx,
      match.id,
      completedAt,
      "MATCH_COMPLETED",
    );

    const resultSummary = normalizeJson(
      {
        source: ResultSource.GAME_MODULE,
        participantCount: normalizedResults.length,
        winners: normalizedResults
          .filter((result) => result.outcome === MatchOutcome.WIN)
          .map((result) => result.participantId),
        draw: normalizedResults.every(
          (result) => result.outcome !== MatchOutcome.WIN,
        ),
        results: normalizedResults.map((result) => ({
          participantId: result.participantId,
          score: result.score,
          placement: result.placement,
          outcome: result.outcome,
          ...(result.metadata === undefined
            ? {}
            : { metadata: result.metadata }),
        })),
        ...(matchMetadata === undefined
          ? {}
          : { metadata: matchMetadata }),
      },
      "Match result summary",
    );

    for (const result of normalizedResults) {
      const participant = match.participants.find(
        (item) => item.id === result.participantId,
      );

      if (!participant) {
        throw new ConflictException(
          "A result references a participant that no longer exists.",
        );
      }

      const existingMetadata = isJsonObject(participant.metadata)
        ? participant.metadata
        : {};

      const updatedMetadata = normalizeJson(
        result.metadata === undefined
          ? existingMetadata
          : {
              ...existingMetadata,
              finalResult: result.metadata,
            },
        "Participant metadata",
      );

      const update = await tx.matchParticipant.updateMany({
        where: {
          id: participant.id,
          matchId: match.id,
          status: participant.status,
        },
        data: {
          finalScore: result.score,
          placement: result.placement,
          finishedAt: participant.finishedAt ?? completedAt,
          metadata: updatedMetadata,
          ...(participant.status === ParticipantStatus.ACTIVE ||
          participant.status === ParticipantStatus.DISCONNECTED
            ? { status: ParticipantStatus.COMPLETED }
            : {}),
        },
      });

      if (update.count !== 1) {
        throw new ConflictException(
          "A participant changed while the match was being completed.",
        );
      }
    }

    const nextAggregateVersion = match.aggregateVersion + 1;

    const matchUpdate = await tx.gameMatch.updateMany({
      where: {
        id: match.id,
        status: MatchStatus.IN_PROGRESS,
        aggregateVersion: match.aggregateVersion,
      },
      data: {
        status: MatchStatus.COMPLETED,
        resultSummary,
        endedAt: completedAt,
        aggregateVersion: {
          increment: 1,
        },
      },
    });

    if (matchUpdate.count !== 1) {
      throw new ApiMessageException("MATCH_CHANGED_RETRY_COMMAND", HttpStatus.CONFLICT);
    }

    await this.outboxService.enqueue(tx, {
      eventId: randomUUID(),
      eventVersion: 1,
      aggregateVersion: nextAggregateVersion,
      occurredAt: completedAt,
      matchId: match.id,
      type: MatchEventType.MATCH_COMPLETED,
      payload: {
        gameKey: match.game.key,
        gameVersion: match.gameVersion,
        configVersion: match.configVersion,
        completedAt: completedAt.toISOString(),
        source: ResultSource.GAME_MODULE,
        results: normalizedResults.map((result) => ({
          participantId: result.participantId,
          score: result.score,
          placement: result.placement,
          outcome: result.outcome,
        })),
      },
    });

    return {
      matchId: match.id,
      status: MatchStatus.COMPLETED,
      aggregateVersion: nextAggregateVersion,
      completedAt: completedAt.toISOString(),
      participantCount: normalizedResults.length,
      results: normalizedResults.map((result) => ({
        participantId: result.participantId,
        score: result.score,
        placement: result.placement,
        outcome: result.outcome,
      })),
    };
  }
}
