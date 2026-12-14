
import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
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
      throw new NotFoundException("الغرفة غير موجودة");
    }

    const player = room.players.find((item) =>
      this.matchesIdentity(item, identity),
    );

    if (!player) {
      throw new ForbiddenException("أنت لست عضواً في هذه الغرفة");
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
        throw new NotFoundException("الغرفة غير موجودة");
      }

      const player = room.players.find((item) =>
        this.matchesIdentity(item, identity),
      );

      if (!player) {
        throw new ForbiddenException("أنت لست عضواً في هذه الغرفة");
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
        message: "تمت مغادرة الغرفة",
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
        throw new NotFoundException("الغرفة غير موجودة");
      }

      const host = room.players.find((player) =>
        this.matchesIdentity(player, identity),
      );

      if (!host || room.hostPlayerId !== host.id) {
        throw new ForbiddenException("هذه الصلاحية لمسؤول الغرفة فقط");
      }

      if (playerId === host.id) {
        throw new BadRequestException("لا يمكنك طرد نفسك");
      }

      const target = room.players.find(
        (player) => player.id === playerId,
      );

      if (!target) {
        throw new NotFoundException("اللاعب غير موجود في الغرفة");
      }

      await tx.roomPlayer.delete({
        where: { id: target.id },
      });

      return {
        success: true,
        message: "تم طرد اللاعب من الغرفة",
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
        throw new NotFoundException("الغرفة غير موجودة");
      }

      if (room.status !== "LOBBY") {
        throw new BadRequestException("لا يمكن تغيير الجاهزية الآن");
      }

      const player = room.players.find((item) =>
        this.matchesIdentity(item, identity),
      );

      if (!player) {
        throw new ForbiddenException("أنت لست عضواً في هذه الغرفة");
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
      throw new NotFoundException("اللعبة غير موجودة أو غير مفعّلة");
    }

    if (data.maxPlayers < 2 || data.maxPlayers > 12) {
      throw new BadRequestException("عدد اللاعبين يجب أن يكون بين 2 و12");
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
      throw new NotFoundException("Room not found.");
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
        throw new NotFoundException("الغرفة غير موجودة");
      }

      if (room.status !== "LOBBY") {
        throw new BadRequestException("الغرفة لا تستقبل لاعبين حاليًا");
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
        throw new BadRequestException("الغرفة مكتملة");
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
      throw new BadRequestException("Room code is required.");
    }

    const room = await this.prisma.gameRoom.findUnique({
      where: { code: normalizedCode },
      select: { id: true },
    });

    if (!room) {
      throw new NotFoundException("Room not found.");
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
      throw new NotFoundException(
        "No active match exists for this room.",
      );
    }

    if (matches.length > 1) {
      throw new ConflictException(
        "Multiple active matches exist for this room.",
      );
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
      throw new BadRequestException("Room code is required.");
    }

    const room = await this.prisma.gameRoom.findUnique({
      where: { code: normalizedCode },
      select: { id: true },
    });

    if (!room) {
      throw new NotFoundException("Room not found.");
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
      throw new NotFoundException(
        "No active match exists for this room.",
      );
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
