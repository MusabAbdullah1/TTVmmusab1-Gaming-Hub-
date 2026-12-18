import { BadRequestException, ConflictException, Injectable, HttpStatus } from "@nestjs/common";
import { ApiMessageException } from "../../common/i18n/api-message.exception";

import { Prisma } from "@hub/database";
import { randomUUID } from "node:crypto";

import { PlayerIdentity } from "../../platform/players/player-identity.service";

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
  TimerType,
} from "./contracts";

interface StartRoundPayload {
  readonly matchId: string;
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
export class StartRoundService {
  constructor(
    private readonly commandService: EngineCommandService,
    private readonly moduleRegistry: GameModuleRegistry,
    private readonly timerService: TimerService,
    private readonly outboxService: OutboxService,
  ) {}

  async start(
    identity: PlayerIdentity,
    matchId: string,
    commandId: string,
  ) {
    assertValidIdentity(identity);

    if (!matchId?.trim()) {
      throw new ApiMessageException("MATCH_ID_REQUIRED", HttpStatus.BAD_REQUEST);
    }

    const command: EngineCommand<StartRoundPayload> = {
      commandId,
      type: EngineCommandType.START_ROUND,
      matchId,
      payload: { matchId },
      issuedAt: new Date(),
    };

    const commandContext: EngineCommandContext = {
      actorUserId:
        identity.type === "ACCOUNT" ? identity.userId : null,
      actorGuestId:
        identity.type === "GUEST" ? identity.guestId : null,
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
            room: {
              include: {
                players: true,
              },
            },
            participants: {
              orderBy: { joinedAt: "asc" },
            },
            rounds: true,
          },
        });

        if (!match) {
          throw new ApiMessageException("MATCH_NOT_FOUND", HttpStatus.NOT_FOUND);
        }

        if (match.roomId !== matchReference.roomId) {
          throw new ConflictException(
            "Match room changed while acquiring locks.",
          );
        }

        if (match.status !== MatchStatus.IN_PROGRESS) {
          throw new ApiMessageException("MATCH_NOT_IN_PROGRESS_FOR_ROUND_START", HttpStatus.CONFLICT);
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
          throw new ApiMessageException("ONLY_ROOM_HOST_CAN_START_ROUND", HttpStatus.FORBIDDEN);
        }

        const orderedRounds = [...match.rounds].sort(
          (a, b) => a.roundNumber - b.roundNumber,
        );

        for (let index = 0; index < orderedRounds.length; index += 1) {
          const round = orderedRounds[index];

          if (round.roundNumber !== index + 1) {
            throw new ApiMessageException("MATCH_ROUND_NUMBERING_GAP", HttpStatus.CONFLICT);
          }

          if (round.status === MatchRoundStatus.IN_PROGRESS) {
            throw new ApiMessageException("ROUND_ALREADY_IN_PROGRESS", HttpStatus.CONFLICT);
          }

          if (
            round.status !== MatchRoundStatus.COMPLETED &&
            round.status !== MatchRoundStatus.SKIPPED
          ) {
            throw new ApiMessageException("PREVIOUS_ROUNDS_NOT_COMPLETED", HttpStatus.CONFLICT);
          }
        }

        const roundNumber = orderedRounds.length + 1;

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

        const settings =
          match.config === null ? {} : match.config;

        if (!isJsonObject(settings)) {
          throw new ApiMessageException("MATCH_CONFIGURATION_INVALID", HttpStatus.BAD_REQUEST);
        }

        const context = GameModuleContextFactory.create(
          match,
          settings,
        );

        const validation = await gameModule.validateRoundStart(
          context,
          roundNumber,
        );

        if (!validation.valid) {
          if (validation.reason !== null && validation.reason !== undefined) {
  throw new BadRequestException({ message: validation.reason, code: validation.code ?? "ROUND_START_REJECTED" });
}
throw new ApiMessageException("ROUND_START_REJECTED", HttpStatus.BAD_REQUEST, validation.code ?? "ROUND_START_REJECTED");
        }

        const proposal = await gameModule.createRoundInitialState(
          context,
          roundNumber,
        );

        if (
          !proposal ||
          typeof proposal !== "object" ||
          !("gameState" in proposal)
        ) {
          throw new ApiMessageException("ROUND_START_PROPOSAL_INVALID", HttpStatus.BAD_REQUEST);
        }

        if (
          proposal.durationMs !== undefined &&
          (
            !Number.isSafeInteger(proposal.durationMs) ||
            proposal.durationMs < 1 ||
            proposal.durationMs > 30 * 24 * 60 * 60 * 1_000
          )
        ) {
          throw new ApiMessageException("ROUND_DURATION_INVALID", HttpStatus.BAD_REQUEST);
        }

        const normalizedState = normalizeJson(
          proposal.gameState,
          "round game state",
        );

        let normalizedMetadata: unknown = null;

        if (proposal.metadata !== undefined) {
          if (!isJsonObject(proposal.metadata)) {
            throw new ApiMessageException("INVALID_ROUND_METADATA", HttpStatus.BAD_REQUEST);
          }

          normalizedMetadata = normalizeJson(
            proposal.metadata,
            "round metadata",
          );
        }

        const startedAt = new Date();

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
            aggregateVersion: {
              increment: 1,
            },
          },
        });

        if (matchUpdate.count !== 1) {
          throw new ConflictException(
            "Match was changed by another operation. Retry with a new command ID.",
          );
        }

        const round = await tx.matchRound.create({
          data: {
            matchId: match.id,
            roundNumber,
            status: MatchRoundStatus.IN_PROGRESS,
            startedAt,
            endsAt: null,
            endedAt: null,
            ...(normalizedMetadata !== null
              ? { metadata: normalizedMetadata as Prisma.InputJsonValue }
              : {}),
          },
        });

        let timer: Awaited<
          ReturnType<TimerService["startInTransaction"]>
        > | null = null;

        if (proposal.durationMs !== undefined) {
          timer = await this.timerService.startInTransaction(
            tx,
            {
              matchId: match.id,
              roundId: round.id,
              type: TimerType.ROUND_TIMER,
              durationMs: proposal.durationMs,
            },
            startedAt,
          );

          await tx.matchRound.update({
            where: { id: round.id },
            data: { endsAt: timer.endsAt },
          });
        }

        await this.outboxService.enqueue(tx, {
          eventId: randomUUID(),
          eventVersion: 1,
          aggregateVersion: match.aggregateVersion + 1,
          occurredAt: startedAt,
          matchId: match.id,
          type: MatchEventType.ROUND_STARTED,
          payload: {
            roundId: round.id,
            roundNumber,
            startedAt: startedAt.toISOString(),
            endsAt: timer?.endsAt?.toISOString() ?? null,
            durationMs: proposal.durationMs ?? null,
          },
        });

        await tx.processedCommand.update({
          where: { commandId },
          data: { matchId: match.id },
        });

        return {
          matchId: match.id,
          roundId: round.id,
          roundNumber,
          status: MatchRoundStatus.IN_PROGRESS,
          aggregateVersion: match.aggregateVersion + 1,
          startedAt: startedAt.toISOString(),
          endsAt: timer?.endsAt?.toISOString() ?? null,
          timerId: timer?.timerId ?? null,
        };
      },
    );
  }
}





