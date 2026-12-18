import {
  CanActivate,
  ExecutionContext,
  Injectable,
  HttpStatus,
  UnauthorizedException,
} from "@nestjs/common";
import { Request } from "express";
import { AuthService } from "../../auth/auth.service";
import { ApiMessageException } from "../../common/i18n/api-message.exception";

@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & {
      user?: unknown;
    }>();

    const requestPath = (request.originalUrl ?? request.url).split("?")[0];

    if (!/^\/admin(?:\/|$)/.test(requestPath)) {
      return true;
    }

    const cookieHeader = request.headers.cookie ?? "";
    const authCookie = cookieHeader
      .split(";")
      .map((cookie) => cookie.trim())
      .find((cookie) => cookie.startsWith("auth_session="));

    if (!authCookie) {
      throw new ApiMessageException("SESSION_NOT_FOUND", HttpStatus.UNAUTHORIZED);
    }

    let token: string;

    try {
      token = decodeURIComponent(
        authCookie.slice("auth_session=".length),
      );
    } catch {
      throw new ApiMessageException("SESSION_INVALID_OR_EXPIRED", HttpStatus.UNAUTHORIZED);
    }

    if (!token) {
      throw new ApiMessageException("SESSION_NOT_FOUND", HttpStatus.UNAUTHORIZED);
    }

    const result = await this.authService.getCurrentUser(token);
    request.user = result.user;

    return true;
  }
}
