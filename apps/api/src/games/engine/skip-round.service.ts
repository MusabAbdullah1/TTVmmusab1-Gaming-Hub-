import {
  BadRequestException,
  ConflictException,
  HttpStatus,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import { Prisma } from "@hub/database";
import { randomUUID } from "node:crypto";

import { PlayerIdentity } from "../../platform/players/player-identity.service";
import { ApiMessageException } from "../../common/i18n/api-message.exception";

import { EngineCommandService } from "./engine-command.service";
import { GameModuleRegistry } from "./game-module.registry";
import { GameModuleContextFactory } from "./game-module-context.factory";
import { OutboxService } from "./outbox.service";
import { TimerService } from "./timer.service";
import { MatchEventType } from "./events/event.types";

import {
  EngineCommand,
  EngineCommandContext,
  EngineCommandType,
  MatchRoundStatus,
  MatchStatus,
} from "./contracts";

interface SkipRoundPayload {
  readonly matchId: string;
  readonly roundId: string;
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertValidIdentity(identity: PlayerIdentity): void {
  if (
    !identity ||
    typeof identity !== "object" ||
    typeof identity.displayName !== "string" ||
    !identity.displayName.trim()
  ) {
    throw new ApiMessageException("INVALID_PLAYER_IDENTITY", HttpStatus.BAD_REQUEST);
  }

  if (identity.type === "ACCOUNT") {
    if (
      typeof identity.userId !== "string" ||
      !identity.userId.trim() ||
      identity.guestId !== null
    ) {
      throw new ApiMessageException("INVALID_ACCOUNT_IDENTITY", HttpStatus.BAD_REQUEST);
    }
    return;
  }

  if (identity.type === "GUEST") {
    if (
      typeof identity.guestId !== "string" ||
      !identity.guestId.trim() ||
      identity.userId !== null
    ) {
      throw new ApiMessageException("INVALID_GUEST_IDENTITY", HttpStatus.BAD_REQUEST);
    }
    return;
  }

  throw new ApiMessageException("UNSUPPORTED_PLAYER_IDENTITY_TYPE", HttpStatus.BAD_REQUEST);
}

function normalizeJson(value: unknown, fieldName: string): unknown {
  let serialized: string | undefined;

  try {
    serialized = JSON.stringify(value);
  } catch {
    throw new BadRequestException(
      `Game module returned invalid ${fieldName}.`,
    );
  }

  if (serialized === undefined) {
    throw new BadRequestException(
      `Game module must return JSON-compatible ${fieldName}.`,
    );
  }

  return JSON.parse(serialized);
}

@Injectable()
export class SkipRoundService {
  constructor(
    private readonly commandService: EngineCommandService,
    private readonly moduleRegistry: GameModuleRegistry,
    private readonly timerService: TimerService,
    private readonly outboxService: OutboxService,
  ) {}

  async skip(
    identity: PlayerIdentity,
    matchId: string,
    roundId: string,
    commandId: string,
  ) {
    assertValidIdentity(identity);

    if (!matchId?.trim() || !roundId?.trim()) {
      throw new ApiMessageException("MATCH_AND_ROUND_IDS_REQUIRED", HttpStatus.BAD_REQUEST);
    }

    const command: EngineCommand<SkipRoundPayload> = {
      commandId,
      type: EngineCommandType.SKIP_ROUND,
      matchId,
      payload: { matchId, roundId },
      issuedAt: new Date(),
    };

    const commandContext: EngineCommandContext = {
      actorUserId: identity.type === "ACCOUNT" ? identity.userId : null,
      actorGuestId: identity.type === "GUEST" ? identity.guestId : null,
      isSystemCommand: false,
    };

    return this.commandService.execute(
      command,
      commandContext,
      async (tx) => {
        const matchReference = await tx.gameMatch.findUnique({
          where: { id: matchId },
          select: { roomId: true },
        });

        if (!matchReference) {
          throw new ApiMessageException("MATCH_NOT_FOUND", HttpStatus.NOT_FOUND);
        }

        if (!matchReference.roomId) {
          throw new ApiMessageException("MATCH_HAS_NO_ROOM", HttpStatus.BAD_REQUEST);
        }

        const lockedRooms = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "GameRoom"
          WHERE "id" = ${matchReference.roomId}
          FOR UPDATE;
        `;

        if (lockedRooms.length !== 1) {
          throw new ApiMessageException("ROOM_NOT_FOUND", HttpStatus.NOT_FOUND);
        }

        const lockedMatches = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "GameMatch"
          WHERE "id" = ${matchId}
          FOR UPDATE;
        `;

        if (lockedMatches.length !== 1) {
          throw new ApiMessageException("MATCH_NOT_FOUND", HttpStatus.NOT_FOUND);
        }

        const match = await tx.gameMatch.findUnique({
          where: { id: matchId },
          include: {
            game: true,
            room: { include: { players: true } },
            participants: { orderBy: { joinedAt: "asc" } },
            rounds: true,
          },
        });

        if (!match) {
          throw new ApiMessageException("MATCH_NOT_FOUND", HttpStatus.NOT_FOUND);
        }

        if (match.roomId !== matchReference.roomId) {
          throw new ApiMessageException("MATCH_ROOM_CHANGED", HttpStatus.CONFLICT);
        }

        if (match.status !== MatchStatus.IN_PROGRESS) {
          throw new ApiMessageException("MATCH_NOT_IN_PROGRESS", HttpStatus.CONFLICT);
        }

        if (!match.room) {
          throw new ApiMessageException("MATCH_HAS_NO_ROOM", HttpStatus.BAD_REQUEST);
        }

        const host = match.room.players.find((player) =>
          identity.type === "ACCOUNT"
            ? player.userId === identity.userId
            : player.guestId === identity.guestId,
        );

        if (!host || match.room.hostPlayerId !== host.id) {
          throw new ApiMessageException("ONLY_HOST_CAN_SKIP_ROUND", HttpStatus.FORBIDDEN);
        }

        const round = match.rounds.find((item) => item.id === roundId);

        if (!round) {
          throw new ApiMessageException("ROUND_NOT_FOUND", HttpStatus.NOT_FOUND);
        }

        const activeRounds = match.rounds.filter(
          (item) => item.status === MatchRoundStatus.IN_PROGRESS,
        );

        if (
          activeRounds.length !== 1 ||
          activeRounds[0].id !== round.id ||
          round.status !== MatchRoundStatus.IN_PROGRESS
        ) {
          throw new ApiMessageException("INVALID_ACTIVE_ROUND_STATE", HttpStatus.CONFLICT);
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

        const settings = match.config === null ? {} : match.config;

        if (!isJsonObject(settings)) {
          throw new ApiMessageException("INVALID_MATCH_CONFIGURATION", HttpStatus.BAD_REQUEST);
        }

        const context = GameModuleContextFactory.create(match, settings);

        const validation = await gameModule.validateRoundSkip(
          context,
          round.id,
        );

        if (!validation.valid) {
          if (validation.reason !== null && validation.reason !== undefined) {
  throw new BadRequestException({ message: validation.reason, code: validation.code ?? "ROUND_SKIP_REJECTED" });
}
throw new ApiMessageException("ROUND_SKIP_REJECTED", HttpStatus.BAD_REQUEST, validation.code ?? "ROUND_SKIP_REJECTED");
        }

        const proposal = await gameModule.handleRoundSkip(
          context,
          round.id,
        );

        if (
          !proposal ||
          typeof proposal !== "object" ||
          !("gameState" in proposal)
        ) {
          throw new ApiMessageException("INVALID_ROUND_SKIP_PROPOSAL", HttpStatus.BAD_REQUEST);
        }

        const normalizedState = normalizeJson(
          proposal.gameState,
          "round game state",
        );

        let normalizedMetadata: unknown;

        if (proposal.metadata !== undefined) {
          if (!isJsonObject(proposal.metadata)) {
            throw new ApiMessageException("INVALID_ROUND_METADATA", HttpStatus.BAD_REQUEST);
          }

          normalizedMetadata = normalizeJson(
            proposal.metadata,
            "round metadata",
          );
        }

        const mergedMetadata =
          normalizedMetadata !== undefined
            ? normalizeJson(
                {
                  ...(isJsonObject(round.metadata) ? round.metadata : {}),
                  ...(isJsonObject(normalizedMetadata) ? normalizedMetadata : {}),
                },
                "round metadata",
              )
            : undefined;
        const skippedAt = new Date();

        const roundUpdate = await tx.matchRound.updateMany({
          where: {
            id: round.id,
            matchId: match.id,
            status: MatchRoundStatus.IN_PROGRESS,
          },
          data: {
            status: MatchRoundStatus.SKIPPED,
            endsAt: null,
            endedAt: skippedAt,
            ...(normalizedMetadata !== undefined
              ? { metadata: mergedMetadata as Prisma.InputJsonValue }
              : {}),
          },
        });

        if (roundUpdate.count !== 1) {
          throw new ApiMessageException("ROUND_LIFECYCLE_CHANGED", HttpStatus.CONFLICT);
        }

        await this.timerService.cancelRoundTimersInTransaction(
          tx,
          match.id,
          round.id,
          skippedAt,
        );

        const matchUpdate = await tx.gameMatch.updateMany({
          where: {
            id: match.id,
            status: MatchStatus.IN_PROGRESS,
            aggregateVersion: match.aggregateVersion,
          },
          data: {
            gameState:
              normalizedState === null
                ? Prisma.JsonNull
                : (normalizedState as Prisma.InputJsonValue),
            aggregateVersion: { increment: 1 },
          },
        });

        if (matchUpdate.count !== 1) {
          throw new ApiMessageException("MATCH_CHANGED_RETRY_COMMAND", HttpStatus.CONFLICT);
        }

        await this.outboxService.enqueue(tx, {
          eventId: randomUUID(),
          eventVersion: 1,
          aggregateVersion: match.aggregateVersion + 1,
          occurredAt: skippedAt,
          matchId: match.id,
          type: MatchEventType.ROUND_SKIPPED,
          payload: {
            roundId: round.id,
            roundNumber: round.roundNumber,
            skippedAt: skippedAt.toISOString(),
            metadata: mergedMetadata ?? null,
          },
        });

        await tx.processedCommand.update({
          where: { commandId },
          data: { matchId: match.id },
        });

        return {
          matchId: match.id,
          roundId: round.id,
          roundNumber: round.roundNumber,
          status: MatchRoundStatus.SKIPPED,
          aggregateVersion: match.aggregateVersion + 1,
          skippedAt: skippedAt.toISOString(),
        };
      },
    );
  }
}

