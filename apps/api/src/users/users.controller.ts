import {
  Controller,
  Get,
  Param,
  NotFoundException,
  Put,
  Post,
  Body,
  Req,
  UnauthorizedException,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
} from "@nestjs/common";

import { Request } from "express";
import { FileInterceptor } from "@nestjs/platform-express";
import { diskStorage } from "multer";
import { randomUUID } from "crypto";
import * as path from "path";

import { UsersService } from "./users.service";
import { UpdateProfileDto } from "./dto/update-profile.dto";
import { AuthService } from "../auth/auth.service";

@Controller("users")
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly authService: AuthService,
  ) {}

  private getToken(request: Request): string {
    const cookieHeader = request.headers.cookie ?? "";

    const authCookie = cookieHeader
      .split(";")
      .map((cookie) => cookie.trim())
      .find((cookie) => cookie.startsWith("auth_session="));

    if (!authCookie) {
      throw new UnauthorizedException("Session not found");
    }

    return decodeURIComponent(
      authCookie.slice("auth_session=".length),
    );
  }

  @Get(":id")
  async findById(@Param("id") id: string) {
    const user = await this.usersService.findById(id);

    if (!user) {
      throw new NotFoundException("User not found");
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
            new BadRequestException(
              "يسمح فقط بصور JPG وPNG وWEBP وGIF",
            ),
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
      throw new BadRequestException("يرجى اختيار صورة");
    }

    if (type !== "avatar" && type !== "cover") {
      throw new BadRequestException("نوع الصورة غير صحيح");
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