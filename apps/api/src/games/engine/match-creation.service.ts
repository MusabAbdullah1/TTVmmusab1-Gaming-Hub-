
import {
  BadRequestException,
  Injectable,
  HttpStatus,
} from "@nestjs/common";
import { ApiMessageException } from "../../common/i18n/api-message.exception";

import { Prisma } from "@hub/database";
import { randomUUID } from "node:crypto";

import { PrismaService } from "../../database/prisma.service";
import { PlayerIdentity } from "../../platform/players/player-identity.service";

import { EngineCommandService } from "./engine-command.service";
import { GameModuleRegistry } from "./game-module.registry";
import { OutboxService } from "./outbox.service";
import { MatchEventType } from "./events/event.types";

import {
  EngineCommand,
  EngineCommandContext,
  EngineCommandType,
  MatchStatus,
  ParticipantStatus,
  ParticipantType,
} from "./contracts";

interface CreateMatchPayload {
  readonly roomCode: string;
}

@Injectable()
export class MatchCreationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly commandService: EngineCommandService,
    private readonly moduleRegistry: GameModuleRegistry,
    private readonly outboxService: OutboxService,
  ) {}

  async createFromRoom(
    identity: PlayerIdentity,
    roomCode: string,
    commandId: string,
  ) {
    const normalizedCode = roomCode.trim().toUpperCase();

    if (!normalizedCode) {
      throw new ApiMessageException("ROOM_CODE_REQUIRED", HttpStatus.BAD_REQUEST);
    }

    const command: EngineCommand<CreateMatchPayload> = {
      commandId,
      type: EngineCommandType.CREATE_MATCH,
      matchId: null,
      payload: {
        roomCode: normalizedCode,
      },
      issuedAt: new Date(),
    };

    const context: EngineCommandContext = {
      actorUserId:
        identity.type === "ACCOUNT" ? identity.userId : null,
      actorGuestId:
        identity.type === "GUEST" ? identity.guestId : null,
      isSystemCommand: false,
    };

    return this.commandService.execute(
      command,
      context,
      async (tx) => {
        await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "GameRoom"
          WHERE "code" = ${normalizedCode}
          FOR UPDATE;
        `;

        const room = await tx.gameRoom.findUnique({
          where: { code: normalizedCode },
          include: {
            game: {
              include: {
                currentVersion: true,
              },
            },
            players: {
              orderBy: { joinedAt: "asc" },
            },
          },
        });

        if (!room) {
          throw new ApiMessageException("ROOM_NOT_FOUND", HttpStatus.NOT_FOUND);
        }

        if (room.status !== "LOBBY") {
          throw new ApiMessageException("ROOM_NOT_AVAILABLE_FOR_MATCH_CREATION", HttpStatus.CONFLICT);
        }

        const host = room.players.find((player) =>
          identity.type === "ACCOUNT"
            ? player.userId === identity.userId
            : player.guestId === identity.guestId,
        );

        if (!host || room.hostPlayerId !== host.id) {
          throw new ApiMessageException("ONLY_ROOM_HOST_CAN_CREATE_MATCH", HttpStatus.FORBIDDEN);
        }

        if (!room.game.enabled) {
          throw new ApiMessageException("GAME_DISABLED", HttpStatus.BAD_REQUEST);
        }

        if (room.players.length === 0) {
          throw new ApiMessageException("MATCH_REQUIRES_PARTICIPANTS", HttpStatus.BAD_REQUEST);
        }

        if (room.players.some((player) => !player.isReady)) {
          throw new ApiMessageException("ALL_PARTICIPANTS_MUST_BE_READY", HttpStatus.BAD_REQUEST);
        }

        const gameVersion = room.game.currentVersion;

        if (
          !gameVersion ||
          !gameVersion.publishedAt ||
          gameVersion.gameId !== room.gameId
        ) {
          throw new ApiMessageException("GAME_PUBLISHED_VERSION_INVALID", HttpStatus.BAD_REQUEST);
        }

        const gameModule = this.moduleRegistry.get(
          room.game.key,
          gameVersion.version,
        );

        const manifest = gameModule.manifest;

        if (
          manifest.key !== room.game.key ||
          manifest.version !== gameVersion.version ||
          manifest.configVersion !== gameVersion.configVersion
        ) {
          throw new ApiMessageException("REGISTERED_GAME_MODULE_VERSION_MISMATCH", HttpStatus.CONFLICT);
        }

        const gameSettings = room.settings ?? {};

        if (
          typeof gameSettings !== "object" ||
          Array.isArray(gameSettings)
        ) {
          throw new ApiMessageException("GAME_SETTINGS_MUST_BE_OBJECT", HttpStatus.BAD_REQUEST, "INVALID_GAME_CONFIG");
        }

        const configValidation = await gameModule.validateConfig(
          gameSettings as Readonly<Record<string, unknown>>,
        );

        if (!configValidation.valid) {
          if (configValidation.reason !== null && configValidation.reason !== undefined) {
  throw new BadRequestException({ message: configValidation.reason, code: configValidation.code ?? "INVALID_GAME_CONFIG" });
}
throw new ApiMessageException("GAME_CONFIGURATION_INVALID", HttpStatus.BAD_REQUEST, configValidation.code ?? "INVALID_GAME_CONFIG");
        }

        if (
          room.players.length < manifest.minPlayers ||
          room.players.length > manifest.maxPlayers
        ) {
          throw new ApiMessageException("PARTICIPANT_COUNT_GAME_REQUIREMENTS", HttpStatus.BAD_REQUEST);
        }

        if (room.players.length > room.maxPlayers) {
          throw new ApiMessageException("ROOM_PARTICIPANT_COUNT_EXCEEDS_CAPACITY", HttpStatus.BAD_REQUEST);
        }

        const existingMatch = await tx.gameMatch.findFirst({
          where: {
            roomId: room.id,
            status: {
              in: [
                MatchStatus.CREATED,
                MatchStatus.IN_PROGRESS,
              ],
            },
          },
          select: { id: true },
        });

        if (existingMatch) {
          throw new ApiMessageException("ROOM_ALREADY_HAS_ACTIVE_MATCH", HttpStatus.CONFLICT);
        }

        const participants = room.players.map((player) => {
          if (
            Boolean(player.userId) === Boolean(player.guestId)
          ) {
            throw new ApiMessageException("ROOM_PARTICIPANT_IDENTITY_INVALID", HttpStatus.BAD_REQUEST);
          }

          return {
            userId: player.userId,
            guestId: player.guestId,
            participantType:
              player.userId !== null
                ? ParticipantType.ACCOUNT
                : ParticipantType.GUEST,
            status: ParticipantStatus.ACTIVE,
            displayName: player.displayName,
          };
        });

        const match = await tx.gameMatch.create({
          data: {
            gameId: room.gameId,
            roomId: room.id,
            gameVersion: gameVersion.version,
            configVersion: gameVersion.configVersion,
            status: MatchStatus.CREATED,
            aggregateVersion: 1,
            config:
              room.settings === null
                ? Prisma.JsonNull
                : (room.settings as Prisma.InputJsonValue),
          },
          select: {
            id: true,
            createdAt: true,
            status: true,
          },
        });

        await tx.matchParticipant.createMany({
          data: participants.map((participant) => ({
            matchId: match.id,
            ...participant,
          })),
        });

        const createdParticipants = await tx.matchParticipant.findMany({
          where: { matchId: match.id },
          select: { id: true },
          orderBy: { joinedAt: "asc" },
        });

        await this.outboxService.enqueue(tx, {
          eventId: randomUUID(),
          eventVersion: 1,
          aggregateVersion: 1,
          occurredAt: match.createdAt,
          matchId: match.id,
          type: MatchEventType.MATCH_CREATED,
          payload: {
            gameKey: room.game.key,
            gameVersion: gameVersion.version,
            configVersion: gameVersion.configVersion,
            roomId: room.id,
            participantCount: participants.length,
            participantIds: createdParticipants.map((participant) => participant.id),
          },
        });
        await tx.processedCommand.update({
          where: { commandId },
          data: { matchId: match.id },
        });

        return {
          matchId: match.id,
          gameKey: room.game.key,
          gameVersion: gameVersion.version,
          configVersion: gameVersion.configVersion,
          status: match.status,
          participantCount: participants.length,
          createdAt: match.createdAt.toISOString(),
        };
      },
    );
  }
}


