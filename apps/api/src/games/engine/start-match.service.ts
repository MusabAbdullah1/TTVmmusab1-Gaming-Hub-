
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import { Prisma } from "@hub/database";
import { randomUUID } from "node:crypto";

import { PrismaService } from "../../database/prisma.service";
import { PlayerIdentity } from "../../platform/players/player-identity.service";

import { EngineCommandService } from "./engine-command.service";
import { GameModuleRegistry } from "./game-module.registry";
import { OutboxService } from "./outbox.service";
import { GameModuleContextFactory } from "./game-module-context.factory";
import { MatchEventType } from "./events/event.types";

import {
  EngineCommand,
  EngineCommandContext,
  EngineCommandType,
  MatchStatus,
  ParticipantStatus,
} from "./contracts";

interface StartMatchPayload {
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

@Injectable()
export class StartMatchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commandService: EngineCommandService,
    private readonly moduleRegistry: GameModuleRegistry,
    private readonly outboxService: OutboxService,
  ) {}

  async start(
    identity: PlayerIdentity,
    matchId: string,
    commandId: string,
  ) {
    if (!matchId?.trim()) {
      throw new BadRequestException("Match ID is required.");
    }

    const command: EngineCommand<StartMatchPayload> = {
      commandId,
      type: EngineCommandType.START_MATCH,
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
          throw new NotFoundException("Match not found.");
        }

        if (!matchReference.roomId) {
          throw new BadRequestException(
            "Match has no room associated with it.",
          );
        }

        const lockedRooms = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "GameRoom"
          WHERE "id" = ${matchReference.roomId}
          FOR UPDATE;
        `;

        if (lockedRooms.length !== 1) {
          throw new NotFoundException("Room not found.");
        }

        const lockedMatches = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "GameMatch"
          WHERE "id" = ${matchId}
          FOR UPDATE;
        `;

        if (lockedMatches.length !== 1) {
          throw new NotFoundException("Match not found.");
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
          throw new NotFoundException("Match not found.");
        }

        if (match.roomId !== matchReference.roomId) {
          throw new ConflictException(
            "Match room changed while acquiring locks.",
          );
        }

        if (match.status !== MatchStatus.CREATED) {
          throw new ConflictException(
            "Only a CREATED match can be started.",
          );
        }

        if (!match.room) {
          throw new BadRequestException(
            "Match has no room associated with it.",
          );
        }

        const host = match.room.players.find((player) =>
          identity.type === "ACCOUNT"
            ? player.userId === identity.userId
            : player.guestId === identity.guestId,
        );

        if (!host || match.room.hostPlayerId !== host.id) {
          throw new ForbiddenException(
            "Only the room host can start this match.",
          );
        }

        if (!match.game.enabled) {
          throw new BadRequestException("Game is disabled.");
        }

        if (
          match.participants.length === 0 ||
          match.participants.some(
            (participant) =>
              participant.status !== ParticipantStatus.ACTIVE,
          )
        ) {
          throw new BadRequestException(
            "All match participants must be active.",
          );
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
          throw new ConflictException(
            "Game module version does not match the match snapshot.",
          );
        }

        if (
          match.participants.length < manifest.minPlayers ||
          match.participants.length > manifest.maxPlayers
        ) {
          throw new BadRequestException(
            "Participant count does not match game requirements.",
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

        const context = GameModuleContextFactory.create(match, settings);

        const validation = await gameModule.validateStart(context);

        if (!validation.valid) {
          throw new BadRequestException({
            message:
              validation.reason ?? "Game cannot be started.",
            code: validation.code ?? "GAME_START_REJECTED",
          });
        }

        const initialState =
          await gameModule.createInitialState(context);

        let serializedState: string | undefined;

        try {
          serializedState = JSON.stringify(initialState);
        } catch {
          throw new BadRequestException(
            "Game module returned an invalid initial state.",
          );
        }

        if (serializedState === undefined) {
          throw new BadRequestException(
            "Game module must return a JSON-compatible initial state.",
          );
        }

        const normalizedState: unknown =
          JSON.parse(serializedState);

        const startedAt = new Date();

        const update = await tx.gameMatch.updateMany({
          where: {
            id: match.id,
            status: MatchStatus.CREATED,
            aggregateVersion: match.aggregateVersion,
          },
          data: {
            status: MatchStatus.IN_PROGRESS,
            gameState:
              normalizedState === null
                ? Prisma.JsonNull
                : (normalizedState as Prisma.InputJsonValue),
            startedAt,
            aggregateVersion: {
              increment: 1,
            },
          },
        });

        if (update.count !== 1) {
          throw new ConflictException(
            "Match was changed by another operation. Retry with a new command ID.",
          );
        }

        await this.outboxService.enqueue(tx, {
          eventId: randomUUID(),
          eventVersion: 1,
          aggregateVersion: match.aggregateVersion + 1,
          occurredAt: startedAt,
          matchId: match.id,
          type: MatchEventType.MATCH_STARTED,
          payload: {
            gameKey: match.game.key,
            gameVersion: match.gameVersion,
            configVersion: match.configVersion,
            roomId: match.roomId,
            startedAt: startedAt.toISOString(),
            participantIds: match.participants.map(
              (participant) => participant.id,
            ),
          },
        });
        await tx.processedCommand.update({
          where: { commandId },
          data: { matchId: match.id },
        });

        return {
          matchId: match.id,
          gameKey: match.game.key,
          gameVersion: match.gameVersion,
          status: MatchStatus.IN_PROGRESS,
          aggregateVersion: match.aggregateVersion + 1,
          startedAt: startedAt.toISOString(),
          participantCount: match.participants.length,
        };
      },
    );
  }
}


