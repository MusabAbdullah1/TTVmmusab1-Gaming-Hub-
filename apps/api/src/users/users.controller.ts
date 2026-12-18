import {
  Controller,
  Get,
  HttpStatus,
  Query,
  Param,
  Put,
  Post,
  Body,
  Req,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";

import { Request } from "express";
import { FileInterceptor } from "@nestjs/platform-express";
import { diskStorage } from "multer";
import { randomUUID } from "crypto";
import * as path from "path";

import { UsersService } from "./users.service";
import { StatisticsService } from "./statistics.service";
import { UpdateProfileDto } from "./dto/update-profile.dto";
import { AuthService } from "../auth/auth.service";
import { ApiMessageException } from "../common/i18n/api-message.exception";

@Controller("users")
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly authService: AuthService,
    private readonly statisticsService: StatisticsService,
  ) {}

  private getToken(request: Request): string {
    const cookieHeader = request.headers.cookie ?? "";

    const authCookie = cookieHeader
      .split(";")
      .map((cookie) => cookie.trim())
      .find((cookie) => cookie.startsWith("auth_session="));

    if (!authCookie) {
      throw new ApiMessageException("SESSION_NOT_FOUND", HttpStatus.UNAUTHORIZED);
    }

    return decodeURIComponent(
      authCookie.slice("auth_session=".length),
    );
  }

  @Get("me/statistics")
  async getMyStatistics(
    @Req() request: Request,
    @Query("period") period = "all",
    @Query("gameId") gameId?: string,
  ) {
    const token = this.getToken(request);
    const currentUser = await this.authService.getCurrentUser(token);
    return this.statisticsService.getUserStatistics(
      currentUser.user.id,
      period,
      gameId,
    );
  }

  @Get("me/statistics/summary")
  async getMyStatisticsSummary(
    @Req() request: Request,
    @Query("period") period = "all",
  ) {
    const token = this.getToken(request);
    const currentUser = await this.authService.getCurrentUser(token);
    return this.statisticsService.getStatisticsSummary(
      currentUser.user.id,
      period,
    );
  }

  @Get("me/statistics/games")
  async getMyGameStatistics(
    @Req() request: Request,
    @Query("period") period = "all",
  ) {
    const token = this.getToken(request);
    const currentUser = await this.authService.getCurrentUser(token);
    return this.statisticsService.getGameStatistics(
      currentUser.user.id,
      period,
    );
  }

  @Get("me/statistics/charts")
  async getMyStatisticsCharts(
    @Req() request: Request,
    @Query("period") period = "all",
    @Query("gameId") gameId?: string,
  ) {
    const token = this.getToken(request);
    const currentUser = await this.authService.getCurrentUser(token);
    return this.statisticsService.getStatisticsCharts(
      currentUser.user.id,
      period,
      gameId,
    );
  }

  @Get("me/statistics/matches")
  async getMyMatchHistory(
    @Req() request: Request,
    @Query("period") period = "all",
    @Query("gameId") gameId?: string,
    @Query("outcome") outcome = "all",
    @Query("order") order = "newest",
    @Query("cursor") cursor?: string,
    @Query("limit") limit?: string,
  ) {
    const token = this.getToken(request);
    const currentUser = await this.authService.getCurrentUser(token);
    return this.statisticsService.getMatchHistory(
      currentUser.user.id,
      {
        period,
        gameId,
        outcome,
        order,
        cursor,
        limit: limit ? Number(limit) : undefined,
      },
    );
  }

  @Get("me/statistics/games/:gameId")
  async getMyGameDetails(
    @Req() request: Request,
    @Param("gameId") gameId: string,
    @Query("period") period = "all",
  ) {
    const token = this.getToken(request);
    const currentUser = await this.authService.getCurrentUser(token);
    return this.statisticsService.getGameDetails(
      currentUser.user.id,
      gameId,
      period,
    );
  }
  @Get(":id")
  async findById(@Param("id") id: string) {
    const user = await this.usersService.findById(id);

    if (!user) {
      throw new ApiMessageException("USER_NOT_FOUND", HttpStatus.NOT_FOUND);
    }

    return user;
  }

  @Put("me/profile")
  async updateMyProfile(
    @Req() request: Request,
    @Body() data: UpdateProfileDto,
  ) {
    const token = this.getToken(request);
    const currentUser = await this.authService.getCurrentUser(token);

    return this.usersService.updateProfile(
      currentUser.user.id,
      data,
    );
  }

  @Post("me/upload")
  @UseInterceptors(
    FileInterceptor("file", {
      storage: diskStorage({
        destination: path.resolve(process.cwd(), "uploads"),
        filename: (_request, file, callback) => {
          const extension = path.extname(file.originalname).toLowerCase();
          callback(null, `${randomUUID()}${extension}`);
        },
      }),
      limits: {
        fileSize: 5 * 1024 * 1024,
      },
      fileFilter: (_request, file, callback) => {
        const allowedTypes = [
          "image/jpeg",
          "image/png",
          "image/webp",
          "image/gif",
        ];

        if (!allowedTypes.includes(file.mimetype)) {
          return callback(
            new ApiMessageException("INVALID_IMAGE_TYPE", HttpStatus.BAD_REQUEST),
            false,
          );
        }

        callback(null, true);
      },
    }),
  )
  async uploadProfileImage(
    @Req() request: Request,
    @UploadedFile() file: Express.Multer.File,
    @Body("type") type: string,
  ) {
    if (!file) {
      throw new ApiMessageException("IMAGE_REQUIRED", HttpStatus.BAD_REQUEST);
    }

    if (type !== "avatar" && type !== "cover") {
      throw new ApiMessageException("INVALID_IMAGE_PURPOSE", HttpStatus.BAD_REQUEST);
    }

    const token = this.getToken(request);
    const currentUser = await this.authService.getCurrentUser(token);

    const publicBaseUrl = (
      process.env.API_PUBLIC_URL ||
      `http://localhost:${process.env.API_PORT || 4000}`
    ).replace(/\/$/, "");

    const imageUrl = `${publicBaseUrl}/uploads/${file.filename}`;

    const user = await this.usersService.updateProfile(
      currentUser.user.id,
      type === "avatar"
        ? { avatarUrl: imageUrl }
        : { coverUrl: imageUrl },
    );

    return {
      success: true,
      url: imageUrl,
      user,
    };
  }
}



