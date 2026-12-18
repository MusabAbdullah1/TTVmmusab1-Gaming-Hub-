
import { Injectable, HttpStatus } from "@nestjs/common";
import { ApiMessageException } from "../common/i18n/api-message.exception";
import { Prisma } from "@hub/database";
import { PrismaService } from "../database/prisma.service";
import { CreateRoomDto } from "./dto/create-room.dto";
import { PlayerIdentity } from "../platform/players/player-identity.service";
import { AbandonMatchService } from "../games/engine/abandon-match.service";
import { StartRoundService } from "../games/engine/start-round.service";
import { CompleteRoundService } from "../games/engine/complete-round.service";
import { SkipRoundService } from "../games/engine/skip-round.service";
import { MatchStatus } from "../games/engine/contracts";
import { randomBytes } from "node:crypto";

@Injectable()
export class RoomsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly abandonMatchService: AbandonMatchService,
    private readonly startRoundService: StartRoundService,
    private readonly completeRoundService: CompleteRoundService,
    private readonly skipRoundService: SkipRoundService,
  ) {}

  private generateRoomCode(): string {
    return randomBytes(4).toString("hex").toUpperCase();
  }

  private matchesIdentity(
    player: { userId: string | null; guestId: string | null },
    identity: PlayerIdentity,
  ): boolean {
    return identity.type === "ACCOUNT"
      ? player.userId === identity.userId
      : player.guestId === identity.guestId;
  }

  async getMyRoomPlayer(identity: PlayerIdentity, code: string) {
    const room = await this.prisma.gameRoom.findUnique({
      where: { code: code.toUpperCase() },
      include: { players: true },
    });

    if (!room) {
      throw new ApiMessageException("ROOM_NOT_FOUND", HttpStatus.NOT_FOUND);
    }

    const player = room.players.find((item) =>
      this.matchesIdentity(item, identity),
    );

    if (!player) {
      throw new ApiMessageException("ROOM_MEMBERSHIP_REQUIRED", HttpStatus.FORBIDDEN);
    }

    return {
      success: true,
      player,
      isHost: room.hostPlayerId === player.id,
    };
  }

  private async lockRoom(
    tx: Prisma.TransactionClient,
    code: string,
  ): Promise<void> {
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "GameRoom"
      WHERE "code" = ${code.toUpperCase()}
      FOR UPDATE;
    `;
  }
  async leaveRoom(identity: PlayerIdentity, code: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockRoom(tx, code);
      const room = await tx.gameRoom.findUnique({
        where: { code: code.toUpperCase() },
        include: {
          players: { orderBy: { joinedAt: "asc" } },
        },
      });

      if (!room) {
        throw new ApiMessageException("ROOM_NOT_FOUND", HttpStatus.NOT_FOUND);
      }

      const player = room.players.find((item) =>
        this.matchesIdentity(item, identity),
      );

      if (!player) {
        throw new ApiMessageException("ROOM_MEMBERSHIP_REQUIRED", HttpStatus.FORBIDDEN);
      }

      const remainingPlayers = room.players.filter(
        (item) => item.id !== player.id,
      );

      if (remainingPlayers.length === 0) {
        await tx.gameRoom.update({
          where: { id: room.id },
          data: {
            status: "CLOSED",
            closedAt: new Date(),
            hostPlayerId: null,
          },
        });
      } else if (room.hostPlayerId === player.id) {
        await tx.gameRoom.update({
          where: { id: room.id },
          data: { hostPlayerId: remainingPlayers[0].id },
        });
      }

      await tx.roomPlayer.delete({
        where: { id: player.id },
      });

      return {
        success: true,
        message: "ROOM_LEFT_SUCCESSFULLY",
      };
    });
  }

  async kickPlayer(
    identity: PlayerIdentity,
    code: string,
    playerId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockRoom(tx, code);
      const room = await tx.gameRoom.findUnique({
        where: { code: code.toUpperCase() },
        include: {
          players: { orderBy: { joinedAt: "asc" } },
        },
      });

      if (!room) {
        throw new ApiMessageException("ROOM_NOT_FOUND", HttpStatus.NOT_FOUND);
      }

      const host = room.players.find((player) =>
        this.matchesIdentity(player, identity),
      );

      if (!host || room.hostPlayerId !== host.id) {
        throw new ApiMessageException("ROOM_HOST_PERMISSION_REQUIRED", HttpStatus.FORBIDDEN);
      }

      if (playerId === host.id) {
        throw new ApiMessageException("ROOM_SELF_KICK_FORBIDDEN", HttpStatus.BAD_REQUEST);
      }

      const target = room.players.find(
        (player) => player.id === playerId,
      );

      if (!target) {
        throw new ApiMessageException("ROOM_PLAYER_NOT_FOUND", HttpStatus.NOT_FOUND);
      }

      await tx.roomPlayer.delete({
        where: { id: target.id },
      });

      return {
        success: true,
        message: "PLAYER_KICKED_FROM_ROOM_SUCCESSFULLY",
      };
    });
  }

  async toggleReady(identity: PlayerIdentity, code: string) {
    return this.prisma.$transaction(async (tx) => {
      await this.lockRoom(tx, code);
      const room = await tx.gameRoom.findUnique({
        where: { code: code.toUpperCase() },
        include: { players: true },
      });

      if (!room) {
        throw new ApiMessageException("ROOM_NOT_FOUND", HttpStatus.NOT_FOUND);
      }

      if (room.status !== "LOBBY") {
        throw new ApiMessageException("ROOM_READY_CHANGE_NOT_ALLOWED", HttpStatus.BAD_REQUEST);
      }

      const player = room.players.find((item) =>
        this.matchesIdentity(item, identity),
      );

      if (!player) {
        throw new ApiMessageException("ROOM_MEMBERSHIP_REQUIRED", HttpStatus.FORBIDDEN);
      }

      const updatedPlayer = await tx.roomPlayer.update({
        where: { id: player.id },
        data: { isReady: !player.isReady },
      });

      return {
        success: true,
        player: updatedPlayer,
      };
    });
  }

  async createRoom(
    identity: PlayerIdentity,
    data: CreateRoomDto,
  ): Promise<{ success: boolean; room: unknown }> {
    const game = await this.prisma.game.findUnique({
      where: { id: data.gameId },
      select: {
        id: true,
        enabled: true,
      },
    });

    if (!game || !game.enabled) {
      throw new ApiMessageException("GAME_NOT_FOUND_OR_DISABLED", HttpStatus.NOT_FOUND);
    }

    if (data.maxPlayers < 2 || data.maxPlayers > 12) {
      throw new ApiMessageException("ROOM_PLAYER_COUNT_INVALID", HttpStatus.BAD_REQUEST);
    }

    const roomCode = this.generateRoomCode();

    const room = await this.prisma.$transaction(async (tx) => {
      const createdRoom = await tx.gameRoom.create({
        data: {
          code: roomCode,
          gameId: game.id,
          maxPlayers: data.maxPlayers,
          ...(data.settings !== undefined
            ? { settings: data.settings as Prisma.InputJsonValue }
            : {}),
        },
      });

      const hostPlayer = await tx.roomPlayer.create({
        data: {
          roomId: createdRoom.id,
          ...(identity.type === "ACCOUNT"
            ? { userId: identity.userId }
            : { guestId: identity.guestId }),
          displayName: identity.displayName,
        },
      });

      return tx.gameRoom.update({
        where: { id: createdRoom.id },
        data: { hostPlayerId: hostPlayer.id },
        include: {
          game: true,
          players: true,
          hostPlayer: true,
        },
      });
    });

    return {
      success: true,
      room,
    };
  }

  async getRoom(
    code: string,
  ): Promise<{ success: boolean; room: unknown }> {
    const room = await this.prisma.gameRoom.findUnique({
      where: { code: code.toUpperCase() },
      select: {
        id: true,
        code: true,
        status: true,
        maxPlayers: true,
        createdAt: true,
        game: {
          select: {
            id: true,
            key: true,
            name: true,
          },
        },
        hostPlayerId: true,
        players: {
          orderBy: { joinedAt: "asc" },
          select: {
            id: true,
            displayName: true,
            isConnected: true,
            isReady: true,
            joinedAt: true,
          },
        },
      },
    });

    if (!room) {
      throw new ApiMessageException("ROOM_NOT_FOUND", HttpStatus.NOT_FOUND);
    }

    return {
      success: true,
      room,
    };
  }

  async joinRoom(
    identity: PlayerIdentity,
    code: string,
  ): Promise<{ success: boolean; player: unknown }> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockRoom(tx, code);
      const room = await tx.gameRoom.findUnique({
        where: { code: code.toUpperCase() },
        include: { players: true },
      });

      if (!room) {
        throw new ApiMessageException("ROOM_NOT_FOUND", HttpStatus.NOT_FOUND);
      }

      if (room.status !== "LOBBY") {
        throw new ApiMessageException("ROOM_NOT_ACCEPTING_PLAYERS", HttpStatus.BAD_REQUEST);
      }

      const existingPlayer = room.players.find((player) =>
        this.matchesIdentity(player, identity),
      );

      if (existingPlayer) {
        return {
          success: true,
          player: existingPlayer,
        };
      }

      if (room.players.length >= room.maxPlayers) {
        throw new ApiMessageException("ROOM_FULL", HttpStatus.BAD_REQUEST);
      }

      const player = await tx.roomPlayer.create({
        data: {
          roomId: room.id,
          ...(identity.type === "ACCOUNT"
            ? { userId: identity.userId }
            : { guestId: identity.guestId }),
          displayName: identity.displayName,
        },
        select: {
          id: true,
          displayName: true,
          isConnected: true,
          joinedAt: true,
        },
      });

      return {
        success: true,
        player,
      };
    });
  }


  private async findSingleActiveMatchId(code: string): Promise<string> {
    const normalizedCode = code.trim().toUpperCase();

    if (!normalizedCode) {
      throw new ApiMessageException("ROOM_CODE_REQUIRED", HttpStatus.BAD_REQUEST);
    }

    const room = await this.prisma.gameRoom.findUnique({
      where: { code: normalizedCode },
      select: { id: true },
    });

    if (!room) {
      throw new ApiMessageException("ROOM_NOT_FOUND", HttpStatus.NOT_FOUND);
    }

    const matches = await this.prisma.gameMatch.findMany({
      where: {
        roomId: room.id,
        status: {
          in: [MatchStatus.CREATED, MatchStatus.IN_PROGRESS],
        },
      },
      select: { id: true },
      orderBy: { createdAt: "desc" },
      take: 2,
    });

    if (matches.length === 0) {
      throw new ApiMessageException("ROOM_ACTIVE_MATCH_NOT_FOUND", HttpStatus.NOT_FOUND);
    }

    if (matches.length > 1) {
      throw new ApiMessageException("ROOM_MULTIPLE_ACTIVE_MATCHES", HttpStatus.CONFLICT);
    }

    return matches[0].id;
  }

  async startActiveRound(
    identity: PlayerIdentity,
    code: string,
    commandId: string,
  ) {
    const matchId = await this.findSingleActiveMatchId(code);
    const result = await this.startRoundService.start(
      identity,
      matchId,
      commandId,
    );

    return { success: true, result };
  }

  async completeActiveRound(
    identity: PlayerIdentity,
    code: string,
    roundId: string,
    commandId: string,
  ) {
    const matchId = await this.findSingleActiveMatchId(code);
    const result = await this.completeRoundService.complete(
      identity,
      matchId,
      roundId,
      commandId,
    );

    return { success: true, result };
  }

  async skipActiveRound(
    identity: PlayerIdentity,
    code: string,
    roundId: string,
    commandId: string,
  ) {
    const matchId = await this.findSingleActiveMatchId(code);
    const result = await this.skipRoundService.skip(
      identity,
      matchId,
      roundId,
      commandId,
    );

    return { success: true, result };
  }

  async abandonActiveMatch(
    identity: PlayerIdentity,
    code: string,
    commandId: string,
  ) {
    const normalizedCode = code.trim().toUpperCase();

    if (!normalizedCode) {
      throw new ApiMessageException("ROOM_CODE_REQUIRED", HttpStatus.BAD_REQUEST);
    }

    const room = await this.prisma.gameRoom.findUnique({
      where: { code: normalizedCode },
      select: { id: true },
    });

    if (!room) {
      throw new ApiMessageException("ROOM_NOT_FOUND", HttpStatus.NOT_FOUND);
    }

    const match = await this.prisma.gameMatch.findFirst({
      where: {
        roomId: room.id,
        status: {
          in: [
            MatchStatus.CREATED,
            MatchStatus.IN_PROGRESS,
          ],
        },
      },
      select: {
        id: true,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    if (!match) {
      throw new ApiMessageException("ROOM_ACTIVE_MATCH_NOT_FOUND", HttpStatus.NOT_FOUND);
    }

    const result = await this.abandonMatchService.abandon(
      identity,
      match.id,
      commandId,
    );

    return {
      success: true,
      result,
    };
  }
}
