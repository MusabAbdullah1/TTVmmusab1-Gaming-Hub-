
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
      throw new BadRequestException("Room code is required.");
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
          throw new NotFoundException("Room not found.");
        }

        if (room.status !== "LOBBY") {
          throw new ConflictException(
            "Room is not available for match creation.",
          );
        }

        const host = room.players.find((player) =>
          identity.type === "ACCOUNT"
            ? player.userId === identity.userId
            : player.guestId === identity.guestId,
        );

        if (!host || room.hostPlayerId !== host.id) {
          throw new ForbiddenException(
            "Only the current room host can create a match.",
          );
        }

        if (!room.game.enabled) {
          throw new BadRequestException("Game is disabled.");
        }

        if (room.players.length === 0) {
          throw new BadRequestException(
            "A match requires participants.",
          );
        }

        if (room.players.some((player) => !player.isReady)) {
          throw new BadRequestException(
            "All participants must be ready.",
          );
        }

        const gameVersion = room.game.currentVersion;

        if (
          !gameVersion ||
          !gameVersion.publishedAt ||
          gameVersion.gameId !== room.gameId
        ) {
          throw new BadRequestException(
            "The game has no valid published version.",
          );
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
          throw new ConflictException(
            "Registered game module does not match the published version.",
          );
        }

        const gameSettings = room.settings ?? {};

        if (
          typeof gameSettings !== "object" ||
          Array.isArray(gameSettings)
        ) {
          throw new BadRequestException({
            message: "Game settings must be a JSON object.",
            code: "INVALID_GAME_CONFIG",
          });
        }

        const configValidation = await gameModule.validateConfig(
          gameSettings as Readonly<Record<string, unknown>>,
        );

        if (!configValidation.valid) {
          throw new BadRequestException({
            message:
              configValidation.reason ??
              "Game configuration is invalid.",
            code:
              configValidation.code ?? "INVALID_GAME_CONFIG",
          });
        }

        if (
          room.players.length < manifest.minPlayers ||
          room.players.length > manifest.maxPlayers
        ) {
          throw new BadRequestException(
            "Participant count does not match game requirements.",
          );
        }

        if (room.players.length > room.maxPlayers) {
          throw new BadRequestException(
            "Participant count exceeds room capacity.",
          );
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
          throw new ConflictException(
            "This room already has an active match.",
          );
        }

        const participants = room.players.map((player) => {
          if (
            Boolean(player.userId) === Boolean(player.guestId)
          ) {
            throw new BadRequestException(
              "A room participant must have exactly one identity.",
            );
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


