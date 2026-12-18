
import {
  Injectable,
  HttpStatus,  UnauthorizedException,
  InternalServerErrorException,
} from "@nestjs/common";

import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

import { ApiMessageException } from "../common/i18n/api-message.exception";
import { PrismaService } from "../database/prisma.service";

type OAuthProvider = "GOOGLE" | "TWITCH" | "KICK" | "TIKTOK";
type OAuthMode = "link" | "login";

type OAuthState = {
  uid: string | null;
  provider: OAuthProvider;
  mode: OAuthMode;
  nonce: string;
  exp: number;
};

type ProviderProfile = {
  id: string;
  username: string | null;
  email?: string | null;
  emailVerified?: boolean;
  avatarUrl?: string | null;
};

@Injectable()
export class OAuthService {
  constructor(private readonly prisma: PrismaService) {}

  private readonly providers: Record<
    OAuthProvider,
    {
      clientId: string;
      clientSecret: string;
      redirectUri: string;
      authorizeUrl: string;
      tokenUrl: string;
    }
  > = {
    GOOGLE: {
      clientId: "",
      clientSecret: "",
      redirectUri: "",
      authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: "https://oauth2.googleapis.com/token",
    },
    TWITCH: {
      clientId: "",
      clientSecret: "",
      redirectUri: "",
      authorizeUrl: "https://id.twitch.tv/oauth2/authorize",
      tokenUrl: "https://id.twitch.tv/oauth2/token",
    },
    KICK: {
      clientId: "",
      clientSecret: "",
      redirectUri: "",
      authorizeUrl: "https://id.kick.com/oauth/authorize",
      tokenUrl: "https://id.kick.com/oauth/token",
    },
    TIKTOK: {
      clientId: "",
      clientSecret: "",
      redirectUri: "",
      authorizeUrl: "https://www.tiktok.com/v2/auth/authorize/",
      tokenUrl: "https://open.tiktokapis.com/v2/oauth/token/",
    },
  };

  private getProviderConfig(provider: OAuthProvider) {
    const prefix = `OAUTH_${provider}`;

    const config = {
      ...this.providers[provider],
      clientId: process.env[`${prefix}_CLIENT_ID`] || "",
      clientSecret: process.env[`${prefix}_CLIENT_SECRET`] || "",
      redirectUri: process.env[`${prefix}_REDIRECT_URI`] || "",
    };

    if (
      !config.clientId ||
      !config.clientSecret ||
      !config.redirectUri
    ) {
      throw new ApiMessageException("OAUTH_PROVIDER_NOT_CONFIGURED", HttpStatus.BAD_REQUEST);
    }

    return config;
  }

  isConfigured(provider: OAuthProvider): boolean {
    try {
      this.getProviderConfig(provider);
      return true;
    } catch {
      return false;
    }
  }

  private getStateSecret(): string {
    const secret = process.env["OAUTH_STATE_SECRET"];

    if (!secret || secret.length < 32) {
      throw new InternalServerErrorException(
        "OAuth state secret must contain at least 32 characters",
      );
    }

    return secret;
  }

  private getEncryptionKey(): Buffer {
    const raw = process.env["OAUTH_TOKEN_ENCRYPTION_KEY"];

    if (!raw) {
      throw new InternalServerErrorException(
        "OAuth encryption key is missing",
      );
    }

    let key: Buffer;

    if (/^[0-9a-fA-F]{64}$/.test(raw)) {
      key = Buffer.from(raw, "hex");
    } else {
      key = Buffer.from(raw, "base64");
    }

    if (key.length !== 32) {
      throw new InternalServerErrorException(
        "OAuth encryption key must decode to 32 bytes",
      );
    }

    return key;
  }

  private encryptToken(value: string): string {
    const iv = randomBytes(12);

    const cipher = createCipheriv(
      "aes-256-gcm",
      this.getEncryptionKey(),
      iv,
    );

    const encrypted = Buffer.concat([
      cipher.update(value, "utf8"),
      cipher.final(),
    ]);

    const tag = cipher.getAuthTag();

    return [
      iv.toString("base64"),
      tag.toString("base64"),
      encrypted.toString("base64"),
    ].join(".");
  }

  decryptToken(value: string): string {
    try {
      const [ivText, tagText, encryptedText] = value.split(".");

      if (!ivText || !tagText || !encryptedText) {
        throw new Error("Invalid encrypted token");
      }

      const decipher = createDecipheriv(
        "aes-256-gcm",
        this.getEncryptionKey(),
        Buffer.from(ivText, "base64"),
      );

      decipher.setAuthTag(Buffer.from(tagText, "base64"));

      return Buffer.concat([
        decipher.update(Buffer.from(encryptedText, "base64")),
        decipher.final(),
      ]).toString("utf8");
    } catch {
      throw new InternalServerErrorException(
        "Unable to decrypt OAuth token",
      );
    }
  }

  private signState(payload: OAuthState): string {
    const body = Buffer.from(
      JSON.stringify(payload),
    ).toString("base64url");

    const signature = createHmac(
      "sha256",
      this.getStateSecret(),
    )
      .update(body)
      .digest("base64url");

    return `${body}.${signature}`;
  }

  verifyState(state: string): OAuthState {
    const parts = state.split(".");

    if (parts.length !== 2) {
      throw new ApiMessageException("OAUTH_STATE_INVALID", HttpStatus.BAD_REQUEST);
    }

    const [body, signature] = parts;

    const expected = createHmac(
      "sha256",
      this.getStateSecret(),
    )
      .update(body)
      .digest();

    const received = Buffer.from(signature, "base64url");

    if (
      received.length !== expected.length ||
      !timingSafeEqual(received, expected)
    ) {
      throw new ApiMessageException("OAUTH_STATE_INVALID", HttpStatus.BAD_REQUEST);
    }

    let payload: OAuthState;

    try {
      payload = JSON.parse(
        Buffer.from(body, "base64url").toString("utf8"),
      );
    } catch {
      throw new ApiMessageException("OAUTH_STATE_INVALID", HttpStatus.BAD_REQUEST);
    }

    if (
      !payload.provider ||
      !["GOOGLE", "TWITCH", "KICK", "TIKTOK"].includes(
        payload.provider,
      ) ||
      !["link", "login"].includes(payload.mode) ||
      !payload.nonce ||
      !payload.exp ||
      payload.exp <= Date.now()
    ) {
      throw new ApiMessageException("OAUTH_STATE_EXPIRED_OR_INVALID", HttpStatus.BAD_REQUEST);
    }

    return payload;
  }

  createAuthorizationUrl(
    provider: OAuthProvider,
    userId: string | null,
    mode: OAuthMode,
  ) {
    const config = this.getProviderConfig(provider);
    const nonce = randomBytes(32).toString("hex");
    const codeVerifier = provider === "KICK" ? randomBytes(32).toString("base64url") : null;
    const codeChallenge = codeVerifier ? createHash("sha256").update(codeVerifier).digest("base64url") : null;

    const state = this.signState({
      uid: userId,
      provider,
      mode,
      nonce,
      exp: Date.now() + 10 * 60 * 1000,
    });

    const url = new URL(config.authorizeUrl);

    url.searchParams.set("client_id", config.clientId);
    url.searchParams.set("redirect_uri", config.redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("state", state);

    if (provider === "GOOGLE") {
      url.searchParams.set("scope", "openid email profile");
      url.searchParams.set("access_type", "offline");
      url.searchParams.set("prompt", "consent");
    }

    if (provider === "TWITCH") {
    url.searchParams.set(
    "scope",
    [
        "user:read:email",
        "user:read:chat",
        "user:write:chat",
        "channel:read:redemptions",
        "channel:manage:redemptions",
        "bits:read",
    ].join(" "),
    );   
    url.searchParams.set("force_verify", "true");
    }

    if (provider === "KICK") {
      url.searchParams.set(
  "scope",
  [
    "user:read",
    "channel:read",
    "channel:rewards:read",
    "channel:rewards:write",
    "chat:write",
    "events:subscribe",
  ].join(" "),
);
      url.searchParams.set("code_challenge", codeChallenge!);
      url.searchParams.set("code_challenge_method", "S256");
    }

    if (provider === "TIKTOK") {
      url.searchParams.set("scope", "user.info.basic");
      url.searchParams.set("client_key", config.clientId);
    }

    return {
      url: url.toString(),
      state,
      nonce,
      codeVerifier,
    };
  }

  async exchangeCode(
    provider: OAuthProvider,
    code: string,
    codeVerifier?: string,
  ): Promise<Record<string, unknown>> {
    const config = this.getProviderConfig(provider);

    let body: URLSearchParams;

    if (provider === "TIKTOK") {
      body = new URLSearchParams({
        client_key: config.clientId,
        client_secret: config.clientSecret,
        code,
        grant_type: "authorization_code",
        redirect_uri: config.redirectUri,
      });
    } else {
      body = new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        code,
        grant_type: "authorization_code",
        redirect_uri: config.redirectUri,
      });
    }

    if (provider === "KICK") {
      if (!codeVerifier) {
        throw new ApiMessageException("OAUTH_PKCE_VERIFIER_MISSING", HttpStatus.BAD_REQUEST);
      }
      body.set("code_verifier", codeVerifier);
    }
    const response = await fetch(config.tokenUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });

    if (!response.ok) {
      throw new ApiMessageException("OAUTH_TOKEN_EXCHANGE_FAILED", HttpStatus.BAD_REQUEST);
    }

    const data: unknown = await response.json();

    if (
      !data ||
      typeof data !== "object" ||
      !("access_token" in data) ||
      typeof data.access_token !== "string"
    ) {
      throw new ApiMessageException("OAUTH_TOKEN_RESPONSE_INVALID", HttpStatus.BAD_REQUEST);
    }

    return data as Record<string, unknown>;
  }

  async fetchProfile(
    provider: OAuthProvider,
    accessToken: string,
  ): Promise<ProviderProfile> {
    const config = this.getProviderConfig(provider);

    let endpoint = "";

    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
    };

    if (provider === "GOOGLE") {
      endpoint =
        "https://openidconnect.googleapis.com/v1/userinfo";
    }

    if (provider === "TWITCH") {
      endpoint = "https://api.twitch.tv/helix/users";
      headers["Client-Id"] = config.clientId;
    }

    if (provider === "KICK") {
      endpoint = "https://api.kick.com/public/v1/users";
    }

    if (provider === "TIKTOK") {
  endpoint =
    "https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,username,avatar_url";
    }

    const response = await fetch(endpoint, { headers });

    if (!response.ok) {
      throw new ApiMessageException("OAUTH_PROFILE_REQUEST_FAILED", HttpStatus.BAD_REQUEST);
    }

    const data: any = await response.json();

    let profile: ProviderProfile | null = null;

    if (provider === "GOOGLE") {
      profile = {
        id: data.sub,
        username: data.name || data.email || null,
        email: data.email || null,
        emailVerified: data.email_verified === true,
        avatarUrl: data.picture || null,
      };
    }

    if (provider === "TWITCH") {
      const item = data.data?.[0];

      if (item) {
        profile = {
          id: String(item.id),
          username: item.display_name || item.login || null,
          email: item.email || null,
          emailVerified: false,
          avatarUrl: item.profile_image_url || null,
        };
      }
    }

    if (provider === "KICK") {
      const item = data.data?.[0] || data.data;

      if (item) {
        profile = {
          id: String(item.user_id || item.id),
          username: item.name || item.username || null,
        };
      }
    }

if (provider === "TIKTOK") {
  const item = data.data?.user;

  if (item) {
    profile = {
      id: item.open_id,
      username: item.username || item.display_name || null,
      avatarUrl: item.avatar_url || null,
    };
  }
}
    if (!profile?.id) {
      throw new ApiMessageException("OAUTH_PROFILE_INVALID", HttpStatus.BAD_REQUEST);
    }

    return profile;
  }


  async findOrCreateSocialUser(
    provider: OAuthProvider,
    profile: ProviderProfile,
    tokenData: Record<string, unknown>,
  ) {
    // إذا كانت الهوية مرتبطة بحساب سابق، نعيد نفس الحساب.
    const existingIdentity = await this.prisma.authIdentity.findFirst({
      where: {
        provider,
        providerAccountId: profile.id,
      },
      select: {
        userId: true,
      },
    });

    if (existingIdentity) {
      return {
        userId: existingIdentity.userId,
        created: false,
      };
    }

    const displayName = (
      profile.username?.trim() || `${provider.toLowerCase()} player`
    ).slice(0, 30);

    const rawUsername = (
      profile.username?.toLowerCase().replace(/[^a-z0-9_]/g, "") ||
      `${provider.toLowerCase()}_player`
    );

    let baseUsername = rawUsername;

    if (!/^[a-z]/.test(baseUsername)) {
      baseUsername = `player_${baseUsername}`;
    }

    baseUsername = baseUsername.slice(0, 20);

    if (baseUsername.length < 3) {
      baseUsername = "player";
    }

    const accessToken =
      typeof tokenData.access_token === "string"
        ? tokenData.access_token
        : null;

    const refreshToken =
      typeof tokenData.refresh_token === "string"
        ? tokenData.refresh_token
        : null;

    // لا نحفظ البريد إلا إذا كان موثقًا من المزود.
    let email: string | null =
      profile.emailVerified && profile.email
        ? profile.email.trim().toLowerCase()
        : null;

    if (email) {
      const existingEmail = await this.prisma.user.findUnique({
        where: { email },
        select: { id: true },
      });

      // لا نربط حسابًا موجودًا بالبريد تلقائيًا.
      if (existingEmail) {
        email = null;
      }
    }

    for (let attempt = 0; attempt < 5; attempt++) {
      const suffix = randomBytes(3).toString("hex");

      const username =
        attempt === 0
          ? baseUsername
          : `${baseUsername.slice(0, 13)}_${suffix}`;

      try {
        const user = await this.prisma.$transaction(async (tx) => {
          return tx.user.create({
            data: {
              displayName,
              username,
              email,
              emailVerifiedAt: email ? new Date() : null,
              avatarUrl: profile.avatarUrl || null,
              authIdentities: {
                create: {
                  provider,
                  providerAccountId: profile.id,
                  providerUsername: profile.username,
                  accessTokenEnc: accessToken
                    ? this.encryptToken(accessToken)
                    : null,
                  refreshTokenEnc: refreshToken
                    ? this.encryptToken(refreshToken)
                    : null,
                  scopes: [],
                },
              },
            },
            select: {
              id: true,
            },
          });
        });

        return {
          userId: user.id,
          created: true,
        };
      } catch (error) {
        const identity = await this.prisma.authIdentity.findFirst({
          where: {
            provider,
            providerAccountId: profile.id,
          },
          select: {
            userId: true,
          },
        });

        if (identity) {
          return {
            userId: identity.userId,
            created: false,
          };
        }

        if (
          error &&
          typeof error === "object" &&
          "code" in error &&
          error.code === "P2002"
        ) {
          continue;
        }

        throw error;
      }
    }

    throw new ApiMessageException("OAUTH_USERNAME_GENERATION_FAILED", HttpStatus.CONFLICT);
  }


  async linkIdentity(
    userId: string,
    provider: OAuthProvider,
    profile: ProviderProfile,
    tokenData: Record<string, unknown>,
  ) {
    const existing = await this.prisma.authIdentity.findFirst({
      where: {
        provider,
        providerAccountId: profile.id,
      },
    });

    if (existing) {
      if (existing.userId === userId) {
        throw new ApiMessageException("OAUTH_IDENTITY_ALREADY_LINKED", HttpStatus.CONFLICT);
      }

      throw new ApiMessageException("OAUTH_IDENTITY_LINKED_TO_ANOTHER_USER", HttpStatus.CONFLICT);
    }

    const accessToken =
      typeof tokenData.access_token === "string"
        ? tokenData.access_token
        : null;

    const refreshToken =
      typeof tokenData.refresh_token === "string"
        ? tokenData.refresh_token
        : null;

    try {
      await this.prisma.authIdentity.create({
        data: {
          userId,
          provider,
          providerAccountId: profile.id,
          providerUsername: profile.username,
          accessTokenEnc: accessToken
            ? this.encryptToken(accessToken)
            : null,
          refreshTokenEnc: refreshToken
            ? this.encryptToken(refreshToken)
            : null,
          scopes:
    typeof tokenData.scope === "string"
        ? tokenData.scope.split(" ").filter(Boolean)
        : Array.isArray(tokenData.scope)
        ? tokenData.scope.filter(
            (scope): scope is string => typeof scope === "string",
            )
        : [],
        },
      });
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "P2002"
      ) {
        throw new ApiMessageException("OAUTH_IDENTITY_ALREADY_LINKED", HttpStatus.CONFLICT);
      }

      throw error;
    }

    return { success: true };
  }

  async listIdentities(userId: string) {
    const [user, identities] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: {
          email: true,
          emailVerifiedAt: true,
        },
      }),
      this.prisma.authIdentity.findMany({
        where: { userId },
        select: {
          id: true,
          provider: true,
          providerUsername: true,
          linkedAt: true,
          passwordHash: true,
        },
        orderBy: { linkedAt: "asc" },
      }),
    ]);

    if (!user) {
      throw new ApiMessageException("AUTHENTICATED_USER_NOT_FOUND", HttpStatus.UNAUTHORIZED);
    }

    return {
      email: user.email,
      emailVerified: Boolean(user.emailVerifiedAt),
      identities: identities.map((identity) => ({
        id: identity.id,
        provider: identity.provider,
        username: identity.providerUsername,
        linkedAt: identity.linkedAt,
        hasPassword: Boolean(identity.passwordHash),
      })),
      providers: {
        GOOGLE: this.isConfigured("GOOGLE"),
        TWITCH: this.isConfigured("TWITCH"),
        KICK: this.isConfigured("KICK"),
        TIKTOK: this.isConfigured("TIKTOK"),
      },
    };
  }

  async unlinkIdentity(
    userId: string,
    provider: OAuthProvider,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const lockedUsers = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "User"
        WHERE "id" = ${userId}
        FOR UPDATE
      `;

      if (!lockedUsers.length) {
        throw new ApiMessageException("AUTHENTICATED_USER_NOT_FOUND", HttpStatus.UNAUTHORIZED);
      }

      const user = await tx.user.findUnique({
        where: { id: userId },
        select: {
          emailVerifiedAt: true,
        },
      });

      const identities = await tx.authIdentity.findMany({
        where: { userId },
        select: {
          id: true,
          provider: true,
          passwordHash: true,
        },
      });

      if (!user) {
        throw new ApiMessageException("AUTHENTICATED_USER_NOT_FOUND", HttpStatus.UNAUTHORIZED);
      }

      const target = identities.find(
        (identity) => identity.provider === provider,
      );

      if (!target) {
        throw new ApiMessageException("OAUTH_IDENTITY_NOT_LINKED", HttpStatus.BAD_REQUEST);
      }

      const hasEmailLogin =
        Boolean(user.emailVerifiedAt) &&
        identities.some(
          (identity) =>
            identity.provider === "EMAIL" &&
            Boolean(identity.passwordHash),
        );

      const otherSocialLogins = identities.filter(
        (identity) =>
          identity.provider !== "EMAIL" &&
          identity.provider !== provider,
      );

      if (!hasEmailLogin && !otherSocialLogins.length) {
        throw new ApiMessageException("OAUTH_LAST_SIGN_IN_METHOD", HttpStatus.BAD_REQUEST);
      }

      await tx.authIdentity.delete({
        where: { id: target.id },
      });

      return { success: true };
    });
  }
}
