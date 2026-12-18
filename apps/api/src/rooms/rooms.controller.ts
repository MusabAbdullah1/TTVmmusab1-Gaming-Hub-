
import {
  Controller,
  HttpStatus,
  Post,
  Get,
  Body,
  Req,
  Param,
} from "@nestjs/common";
import { Request } from "express";
import { ApiMessageException } from "../common/i18n/api-message.exception";
import { randomUUID } from "node:crypto";

import { RoomsService } from "./rooms.service";
import { CreateRoomDto } from "./dto/create-room.dto";
import { PlayerIdentityService } from "../platform/players/player-identity.service";

@Controller("rooms")
export class RoomsController {
  constructor(
    private readonly roomsService: RoomsService,
    private readonly playerIdentityService: PlayerIdentityService,
  ) {}

  @Post()
  async createRoom(
    @Body() data: CreateRoomDto,
    @Req() request: Request,
  ): Promise<{ success: boolean; room: unknown }> {
    const identity = await this.playerIdentityService.resolve(request);
    return this.roomsService.createRoom(identity, data);
  }

  @Get(":code")
  async getRoom(
    @Param("code") code: string,
  ): Promise<{ success: boolean; room: unknown }> {
    return this.roomsService.getRoom(code);
  }

  @Get(":code/me")
  async getMyRoomPlayer(
    @Param("code") code: string,
    @Req() request: Request,
  ) {
    const identity = await this.playerIdentityService.resolve(request);
    return this.roomsService.getMyRoomPlayer(identity, code);
  }

  @Post(":code/join")
  async joinRoom(
    @Param("code") code: string,
    @Req() request: Request,
  ): Promise<{ success: boolean; player: unknown }> {
    const identity = await this.playerIdentityService.resolve(request);
    return this.roomsService.joinRoom(identity, code);
  }

  @Post(":code/leave")
  async leaveRoom(
    @Param("code") code: string,
    @Req() request: Request,
  ) {
    const identity = await this.playerIdentityService.resolve(request);
    return this.roomsService.leaveRoom(identity, code);
  }

  @Post(":code/kick/:playerId")
  async kickPlayer(
    @Param("code") code: string,
    @Param("playerId") playerId: string,
    @Req() request: Request,
  ) {
    const identity = await this.playerIdentityService.resolve(request);
    return this.roomsService.kickPlayer(identity, code, playerId);
  }

  @Post(":code/ready")
  async toggleReady(
    @Param("code") code: string,
    @Req() request: Request,
  ) {
    const identity = await this.playerIdentityService.resolve(request);
    return this.roomsService.toggleReady(identity, code);
  }


  @Post(":code/start-round")
  async startRound(
    @Param("code") code: string,
    @Req() request: Request,
  ) {
    const identity = await this.playerIdentityService.resolve(request);
    const commandId = this.getIdempotencyKey(request);

    return this.roomsService.startActiveRound(identity, code, commandId);
  }

  @Post(":code/rounds/:roundId/complete")
  async completeRound(
    @Param("code") code: string,
    @Param("roundId") roundId: string,
    @Req() request: Request,
  ) {
    const identity = await this.playerIdentityService.resolve(request);
    const commandId = this.getIdempotencyKey(request);

    return this.roomsService.completeActiveRound(
      identity,
      code,
      roundId,
      commandId,
    );
  }

  @Post(":code/rounds/:roundId/skip")
  async skipRound(
    @Param("code") code: string,
    @Param("roundId") roundId: string,
    @Req() request: Request,
  ) {
    const identity = await this.playerIdentityService.resolve(request);
    const commandId = this.getIdempotencyKey(request);

    return this.roomsService.skipActiveRound(
      identity,
      code,
      roundId,
      commandId,
    );
  }

  private getIdempotencyKey(request: Request): string {
    const headerCount = request.rawHeaders.filter(
      (header, index) =>
        index % 2 === 0 &&
        header.toLowerCase() === "idempotency-key",
    ).length;

    if (headerCount !== 1) {
      throw new ApiMessageException("IDEMPOTENCY_KEY_HEADER_COUNT_INVALID", HttpStatus.BAD_REQUEST);
    }

    const value = request.headers["idempotency-key"];

    if (typeof value !== "string") {
      throw new ApiMessageException("IDEMPOTENCY_KEY_HEADER_INVALID", HttpStatus.BAD_REQUEST);
    }

    const key = value.trim();

    if (!key) {
      throw new ApiMessageException("IDEMPOTENCY_KEY_EMPTY", HttpStatus.BAD_REQUEST);
    }

    if (key.length > 128) {
      throw new ApiMessageException("IDEMPOTENCY_KEY_TOO_LONG", HttpStatus.BAD_REQUEST);
    }

    return key;
  }

  @Post(":code/abandon-match")
  async abandonActiveMatch(
    @Param("code") code: string,
    @Req() request: Request,
  ) {
    const identity = await this.playerIdentityService.resolve(request);

    return this.roomsService.abandonActiveMatch(
      identity,
      code,
      randomUUID(),
    );
  }
}
