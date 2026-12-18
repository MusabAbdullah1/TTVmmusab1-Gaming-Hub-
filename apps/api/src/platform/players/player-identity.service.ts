import { Injectable, UnauthorizedException, HttpStatus } from "@nestjs/common";
import { Request } from "express";

import { AuthService } from "../../auth/auth.service";
import { GuestsService } from "../../guests/guests.service";
import { ApiMessageException } from "../../common/i18n/api-message.exception";

export type PlayerIdentity =
  | {
      type: "ACCOUNT";
      userId: string;
      guestId: null;
      displayName: string;
    }
  | {
      type: "GUEST";
      userId: null;
      guestId: string;
      displayName: string;
    };

@Injectable()
export class PlayerIdentityService {
  constructor(
    private readonly authService: AuthService,
    private readonly guestsService: GuestsService,
  ) {}

  private getCookie(
    cookieHeader: string | undefined,
    name: string,
  ): string | null {
    if (!cookieHeader) {
      return null;
    }

    const prefix = `${name}=`;

    const cookie = cookieHeader
      .split(";")
      .map((item) => item.trim())
      .find((item) => item.startsWith(prefix));

    if (!cookie) {
      return null;
    }

    const value = cookie.slice(prefix.length);

    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }

  async resolve(request: Request): Promise<PlayerIdentity> {
    const cookieHeader = request.headers.cookie;

    const authToken = this.getCookie(cookieHeader, "auth_session");

    // الحساب المسجل له الأولوية دائمًا.
    if (authToken) {
      try {
        const result = await this.authService.getCurrentUser(authToken);

        return {
          type: "ACCOUNT",
          userId: result.user.id,
          guestId: null,
          displayName: result.user.displayName,
        };
      } catch (error) {
        // ننتقل للضيف فقط إذا كانت جلسة الحساب غير صالحة.
        if (!(error instanceof UnauthorizedException)) {
          throw error;
        }
      }
    }

    const guestToken = this.getCookie(cookieHeader, "guest_session");

    if (guestToken) {
      const guest = await this.guestsService.findGuestByToken(guestToken);

      if (guest) {
        return {
          type: "GUEST",
          userId: null,
          guestId: guest.id,
          displayName: guest.displayName,
        };
      }
    }

    throw new ApiMessageException("PLAYER_SESSION_NOT_FOUND_OR_EXPIRED", HttpStatus.UNAUTHORIZED);
  }
}
