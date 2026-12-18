import {
  Body,
  Controller,
  Post,
  Get,
  Delete,
  Query,
  HttpStatus,

  Res,
  Req,
} from "@nestjs/common";

import { ApiMessageException } from "../common/i18n/api-message.exception";
import { AuthService } from "./auth.service";
import { RegisterDto } from "./dto/register.dto";
import { ResendVerificationDto } from "./dto/resend-verification.dto";
import { LoginDto } from "./dto/login.dto";
import { Request, Response } from "express";
import { ForgotPasswordDto } from "./dto/forgot-password.dto";
import { ResetPasswordDto } from "./dto/reset-password.dto";

@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post("register")
  register(@Body() data: RegisterDto) {
    return this.authService.register(data);
  }

    @Post("resend-verification")
  resendVerification(@Body() data: ResendVerificationDto) {
    return this.authService.resendVerificationEmail(data.email);
  }

  @Get("verify-email")
  verifyEmail(@Query("token") token: string) {
    if (!token) {
      throw new ApiMessageException("VERIFICATION_TOKEN_REQUIRED", HttpStatus.BAD_REQUEST);
    }

    return this.authService.verifyEmail(token);
  }


  @Post("forgot-password")
  forgotPassword(@Body() data: ForgotPasswordDto) {
    return this.authService.requestPasswordReset(data.email);
  }

  @Post("reset-password")
  resetPassword(@Body() data: ResetPasswordDto) {
    return this.authService.resetPassword(
      data.token,
      data.password,
    );
  }

  
  @Post("login")
  async login(
    @Body() data: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.login(data);

    response.cookie("auth_session", result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: result.expiresAt,
    });

    return {
      success: true,
      user: result.user,
    };
  }


  @Get("me")
  async getCurrentUser(@Req() request: Request) {
    const cookieHeader = request.headers.cookie ?? "";

    const authCookie = cookieHeader
      .split(";")
      .map((cookie) => cookie.trim())
      .find((cookie) => cookie.startsWith("auth_session="));

    const token = authCookie
      ? decodeURIComponent(authCookie.slice("auth_session=".length))
      : undefined;

    return this.authService.getCurrentUser(token ?? "");
  }


  @Delete("logout")
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const cookieHeader = request.headers.cookie ?? "";

    const authCookie = cookieHeader
      .split(";")
      .map((cookie) => cookie.trim())
      .find((cookie) => cookie.startsWith("auth_session="));

    const token = authCookie
      ? decodeURIComponent(authCookie.slice("auth_session=".length))
      : undefined;

    await this.authService.logout(token ?? "");

    response.clearCookie("auth_session", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    });

    return { success: true };
  }


}
