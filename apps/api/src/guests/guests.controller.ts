
import {
  Body,
  Controller,
  Post,
  Get,
  Delete,
  Req,
  Res,
  UseGuards,
  HttpStatus,
} from "@nestjs/common";
import { Request, Response } from "express";
import { ApiMessageException } from "../common/i18n/api-message.exception";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";

import { GuestsService } from "./guests.service";
import { CreateGuestDto } from "./dto/create-guest.dto";

@Controller("guests")
export class GuestsController {
  constructor(private readonly guestsService: GuestsService) {}

  // إنشاء ضيف جديد
  @Post()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async createGuest(
    @Body() data: CreateGuestDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const { guest, token } =
      await this.guestsService.createGuest(data.displayName);

    response.cookie("guest_session", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: guest.expiresAt,
    });

    return { guest };
  }

  // استرجاع بيانات الضيف الحالي
  @Get("me")
  async getCurrentGuest(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const cookieHeader = request.headers.cookie ?? "";

    const guestCookie = cookieHeader
      .split(";")
      .map((cookie) => cookie.trim())
      .find((cookie) => cookie.startsWith("guest_session="));

    const token = guestCookie?.slice("guest_session=".length);

    if (!token) {
      throw new ApiMessageException("GUEST_SESSION_NOT_FOUND", HttpStatus.UNAUTHORIZED);
    }

    const guest = await this.guestsService.findGuestByToken(token);

    if (!guest) {
      response.clearCookie("guest_session", {
        path: "/",
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
      });

      throw new ApiMessageException("GUEST_SESSION_INVALID_OR_EXPIRED", HttpStatus.UNAUTHORIZED);
    }

    return { guest };
  }
    // تسجيل خروج الضيف
  @Delete("me")
  async logoutGuest(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const cookieHeader = request.headers.cookie ?? "";

    const guestCookie = cookieHeader
      .split(";")
      .map((cookie) => cookie.trim())
      .find((cookie) => cookie.startsWith("guest_session="));

    const token = guestCookie?.slice("guest_session=".length);

    if (token) {
      await this.guestsService.deleteGuestSession(token);
    }

    response.clearCookie("guest_session", {
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
    });

    return { success: true };
  }
}
