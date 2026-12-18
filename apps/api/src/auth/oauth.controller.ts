
import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Req,
  Res,
  HttpStatus,
} from "@nestjs/common";

import { ApiMessageException } from "../common/i18n/api-message.exception";
import { AuthService } from "./auth.service";
import { OAuthService } from "./oauth.service";
import { timingSafeEqual } from "node:crypto";

type OAuthProvider = "GOOGLE" | "TWITCH" | "KICK" | "TIKTOK";

@Controller("auth")
export class OAuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly oauthService: OAuthService,
  ) {}

  private getCookie(request: any, name: string): string | null {
    const cookieHeader = request.headers?.cookie;

    if (!cookieHeader) return null;

    const cookies = cookieHeader.split(";");

    for (const cookie of cookies) {
      const separator = cookie.indexOf("=");

      if (separator === -1) continue;

      const key = cookie.slice(0, separator).trim();
      const value = cookie.slice(separator + 1).trim();

      if (key === name) {
        return decodeURIComponent(value);
      }
    }

    return null;
  }

  private getToken(request: any): string {
    const token = this.getCookie(request, "auth_session");

    if (!token) {
      throw new ApiMessageException("SESSION_NOT_FOUND", HttpStatus.UNAUTHORIZED);
    }

    return token;
  }

  private getProvider(value: string): OAuthProvider {
    const provider = value.toUpperCase();

    if (
      !["GOOGLE", "TWITCH", "KICK", "TIKTOK"].includes(provider)
    ) {
      throw new ApiMessageException("OAUTH_PROVIDER_UNSUPPORTED", HttpStatus.BAD_REQUEST);
    }

    return provider as OAuthProvider;
  }

  private getWebUrl(): string {
    return (
      process.env["WEB_ORIGIN"] ||
      "http://localhost:3001"
    ).replace(/\/$/, "");
  }

  @Get("identities")
  async listIdentities(@Req() request: any) {
    const token = this.getToken(request);
    const result = await this.authService.getCurrentUser(token);

    return this.oauthService.listIdentities(result.user.id);
  }

  @Post("identities/:provider/start")
  async startLinking(
    @Param("provider") providerParam: string,
    @Req() request: any,
    @Res({ passthrough: true }) response: any,
  ) {
    const provider = this.getProvider(providerParam);
    const token = this.getToken(request);

    const result = await this.authService.getCurrentUser(token);

    const authorization =
      this.oauthService.createAuthorizationUrl(
        provider,
        result.user.id,
        "link",
      );

    response.cookie(
      `oauth_nonce_${provider.toLowerCase()}`,
      authorization.nonce,
      {
        httpOnly: true,
        secure: process.env["NODE_ENV"] === "production",
        sameSite: "lax",
        path: `/auth/oauth/${provider.toLowerCase()}/callback`,
        maxAge: 10 * 60 * 1000,
      },
    );

    if (provider === "KICK" && authorization.codeVerifier) {
      response.cookie("oauth_pkce_kick", authorization.codeVerifier, {
        httpOnly: true,
        secure: process.env["NODE_ENV"] === "production",
        sameSite: "lax",
        path: "/auth/oauth/kick/callback",
        maxAge: 10 * 60 * 1000,
      });
    }
    return {
      success: true,
      url: authorization.url,
    };
  }


  @Post("oauth/:provider/login")
  async startSocialLogin(
    @Param("provider") providerParam: string,
    @Res({ passthrough: true }) response: any,
  ) {
    const provider = this.getProvider(providerParam);

    const authorization =
      this.oauthService.createAuthorizationUrl(
        provider,
        null,
        "login",
      );

    response.cookie(
      `oauth_nonce_${provider.toLowerCase()}`,
      authorization.nonce,
      {
        httpOnly: true,
        secure: process.env["NODE_ENV"] === "production",
        sameSite: "lax",
        path: `/auth/oauth/${provider.toLowerCase()}/callback`,
        maxAge: 10 * 60 * 1000,
      },
    );

    if (provider === "KICK" && authorization.codeVerifier) {
      response.cookie("oauth_pkce_kick", authorization.codeVerifier, {
        httpOnly: true,
        secure: process.env["NODE_ENV"] === "production",
        sameSite: "lax",
        path: "/auth/oauth/kick/callback",
        maxAge: 10 * 60 * 1000,
      });
    }
    return {
      success: true,
      url: authorization.url,
    };
  }



  @Get("oauth/:provider/callback")
  async callback(
    @Param("provider") providerParam: string,
    @Req() request: any,
    @Res() response: any,
  ) {
    const provider = this.getProvider(providerParam);
    const providerKey = provider.toLowerCase();

    const redirect = (mode: "link" | "login", status: string) => {
      const path =
  mode === "link" || status === "success"
    ? "/profile"
    : "/login";
      response.redirect(
        `${this.getWebUrl()}${path}?oauth=${status}`,
      );
    };

    const clearNonce = () => {
      response.clearCookie(`oauth_nonce_${providerKey}`, {
        path: `/auth/oauth/${providerKey}/callback`,
      });
      if (provider === "KICK") {
        response.clearCookie("oauth_pkce_kick", {
          path: "/auth/oauth/kick/callback",
        });
      }
    };

    let mode: "link" | "login" = "login";

    try {
      const code = request.query?.code;
      const state = request.query?.state;
      const providerError = request.query?.error;

      if (providerError || typeof code !== "string") {
        throw new ApiMessageException("OAUTH_AUTHORIZATION_INCOMPLETE", HttpStatus.BAD_REQUEST);
      }

      if (typeof state !== "string") {
        throw new ApiMessageException("OAUTH_STATE_MISSING", HttpStatus.BAD_REQUEST);
      }

      const payload = this.oauthService.verifyState(state);

      if (
        payload.provider !== provider ||
        (payload.mode !== "link" && payload.mode !== "login")
      ) {
        throw new ApiMessageException("OAUTH_STATE_MISMATCH", HttpStatus.BAD_REQUEST);
      }

      mode = payload.mode;

      const savedNonce = this.getCookie(
        request,
        `oauth_nonce_${providerKey}`,
      );

      if (
        !savedNonce ||
        savedNonce.length !== payload.nonce.length ||
        !timingSafeEqual(
          Buffer.from(savedNonce),
          Buffer.from(payload.nonce),
        )
      ) {
        throw new ApiMessageException("OAUTH_STATE_VERIFICATION_FAILED", HttpStatus.UNAUTHORIZED);
      }

      let userId: string | null = null;

      if (mode === "link") {
        if (!payload.uid) {
          throw new ApiMessageException("OAUTH_ACCOUNT_OWNER_MISSING", HttpStatus.UNAUTHORIZED);
        }

        const sessionToken = this.getToken(request);
        const currentUser =
          await this.authService.getCurrentUser(sessionToken);

        if (currentUser.user.id !== payload.uid) {
          throw new ApiMessageException("OAUTH_SESSION_MISMATCH", HttpStatus.UNAUTHORIZED);
        }

        userId = currentUser.user.id;
      } else if (payload.uid !== null) {
        throw new ApiMessageException("OAUTH_LOGIN_STATE_INVALID", HttpStatus.UNAUTHORIZED);
      }

        const codeVerifier =
        provider === "KICK"
            ? this.getCookie(request, "oauth_pkce_kick") ?? undefined
            : undefined;
            
      if (provider === "KICK" && !codeVerifier) {
        throw new ApiMessageException("OAUTH_PKCE_VERIFIER_MISSING", HttpStatus.UNAUTHORIZED);
      }

      const tokenData = await this.oauthService.exchangeCode(
        provider,
        code,
        codeVerifier,
      );
      const accessToken = tokenData.access_token;

      if (typeof accessToken !== "string") {
        throw new ApiMessageException("OAUTH_ACCESS_TOKEN_INVALID", HttpStatus.BAD_REQUEST);
      }

      const profile = await this.oauthService.fetchProfile(
        provider,
        accessToken,
      );

      if (mode === "link") {
        await this.oauthService.linkIdentity(
          userId!,
          provider,
          profile,
          tokenData,
        );

        clearNonce();
        return redirect("link", "success");
      }

      const socialUser =
        await this.oauthService.findOrCreateSocialUser(
          provider,
          profile,
          tokenData,
        );

      const session = await this.authService.createSocialSession(
        socialUser.userId,
      );

      response.cookie("auth_session", session.token, {
        httpOnly: true,
        secure: process.env["NODE_ENV"] === "production",
        sameSite: "lax",
        path: "/",
        expires: session.expiresAt,
      });

      clearNonce();
      return redirect("login", "success");
    } catch (error) {
      clearNonce();
      return redirect(mode, "error");
    }
  }

  @Delete("identities/:provider")
  async unlinkIdentity(
    @Param("provider") providerParam: string,
    @Req() request: any,
  ) {
    const provider = this.getProvider(providerParam);
    const token = this.getToken(request);

    const result = await this.authService.getCurrentUser(token);

    return this.oauthService.unlinkIdentity(
      result.user.id,
      provider,
    );
  }
}
