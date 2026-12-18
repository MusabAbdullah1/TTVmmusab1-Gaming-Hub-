
import {
  Injectable,
  HttpStatus,


} from "@nestjs/common";
import { ApiMessageException } from "../common/i18n/api-message.exception";
import * as argon2 from "argon2";
import { randomBytes, createHash } from "node:crypto";
import { LoginDto } from "./dto/login.dto";

import { PrismaService } from "../database/prisma.service";
import { MailService } from "../mail/mail.service";
import { RegisterDto } from "./dto/register.dto";

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mailService: MailService,
  ) {}

  async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id,
    });
  }

  async verifyPassword(
    passwordHash: string,
    password: string,
  ): Promise<boolean> {
    try {
      return await argon2.verify(passwordHash, password);
    } catch {
      return false;
    }
  }

  async verifyUserPassword(
    userId: string,
    password: string,
  ): Promise<boolean> {
    const identity = await this.prisma.authIdentity.findFirst({
      where: {
        userId,
        provider: "EMAIL",
      },
      select: {
        passwordHash: true,
      },
    });

    if (!identity?.passwordHash) {
      return false;
    }

    return this.verifyPassword(identity.passwordHash, password);
  }
  private hashToken(token: string): string {
    return createHash("sha256")
      .update(token)
      .digest("hex");
  }

  async register(data: RegisterDto) {
    const email = data.email.trim().toLowerCase();
    const username = data.username.trim().toLowerCase();

    const [existingUser, existingIdentity, existingUsername] =
      await Promise.all([
        this.prisma.user.findUnique({
          where: { email },
        }),
        this.prisma.authIdentity.findFirst({
          where: {
            provider: "EMAIL",
            providerAccountId: email,
          },
        }),
        this.prisma.user.findUnique({
          where: { username },
        }),
      ]);

    if (existingUser || existingIdentity) {
      throw new ApiMessageException("EMAIL_ALREADY_REGISTERED", HttpStatus.CONFLICT);
    }

    if (existingUsername) {
      throw new ApiMessageException("USERNAME_ALREADY_TAKEN", HttpStatus.CONFLICT);
    }

    const passwordHash = await this.hashPassword(data.password);

    const token = randomBytes(32).toString("hex");
    const tokenHash = this.hashToken(token);

    const expiresAt = new Date(
      Date.now() + 24 * 60 * 60 * 1000,
    );

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.user.create({
          data: {
            displayName: data.displayName.trim(),
            username,
            email,
            authIdentities: {
              create: {
                provider: "EMAIL",
                providerAccountId: email,
                passwordHash,
                scopes: [],
              },
            },
            emailVerifications: {
              create: {
                email,
                tokenHash,
                expiresAt,
                status: "PENDING",
              },
            },
          },
        });
      });
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "P2002"
      ) {
        throw new ApiMessageException("EMAIL_OR_USERNAME_ALREADY_TAKEN", HttpStatus.CONFLICT);
      }

      throw error;
    }

    await this.mailService.sendVerificationEmail(email, token);

    return {
      success: true,
      message: "ACCOUNT_CREATED_CHECK_EMAIL",
    };
  }

  async verifyEmail(token: string) {
    if (!token || token.length !== 64) {
      throw new ApiMessageException("INVALID_VERIFICATION_TOKEN", HttpStatus.BAD_REQUEST);
    }

    const tokenHash = this.hashToken(token);

    const verification =
      await this.prisma.emailVerification.findUnique({
        where: { tokenHash },
      });

    if (!verification || verification.status !== "PENDING") {
      throw new ApiMessageException("VERIFICATION_LINK_INVALID", HttpStatus.BAD_REQUEST);
    }

    const now = new Date();

    if (verification.expiresAt <= now) {
      await this.prisma.emailVerification.updateMany({
        where: {
          id: verification.id,
          status: "PENDING",
        },
        data: {
          status: "EXPIRED",
        },
      });

      throw new ApiMessageException("VERIFICATION_LINK_EXPIRED", HttpStatus.BAD_REQUEST);
    }

    await this.prisma.$transaction(async (tx) => {
      const result = await tx.emailVerification.updateMany({
        where: {
          id: verification.id,
          status: "PENDING",
          expiresAt: {
            gt: now,
          },
        },
        data: {
          status: "VERIFIED",
          verifiedAt: now,
        },
      });

      if (result.count !== 1) {
        throw new ApiMessageException("VERIFICATION_LINK_INVALID_OR_EXPIRED", HttpStatus.BAD_REQUEST);
      }

      await tx.user.update({
        where: {
          id: verification.userId,
        },
        data: {
          emailVerifiedAt: now,
        },
      });
    });

    return {
      success: true,
      message: "EMAIL_VERIFIED_SUCCESSFULLY",
    };
  }

  async resendVerificationEmail(emailInput: string) {
    const email = emailInput.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: { email },
    });

    if (!user || user.emailVerifiedAt) {
      return {
        success: true,
        message:
          "VERIFICATION_REQUEST_PROCESSED",
      };
    }

    const token = randomBytes(32).toString("hex");
    const tokenHash = this.hashToken(token);

    const expiresAt = new Date(
      Date.now() + 24 * 60 * 60 * 1000,
    );

    await this.prisma.$transaction(async (tx) => {
      await tx.emailVerification.updateMany({
        where: {
          userId: user.id,
          status: "PENDING",
        },
        data: {
          status: "EXPIRED",
        },
      });

      await tx.emailVerification.create({
        data: {
          userId: user.id,
          email,
          tokenHash,
          expiresAt,
          status: "PENDING",
        },
      });
    });

    await this.mailService.sendVerificationEmail(email, token);

    return {
      success: true,
      message: "VERIFICATION_EMAIL_RESENT",
    };
  }

  async login(data: LoginDto) {
    const email = data.email.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        authIdentities: {
          where: {
            provider: "EMAIL",
          },
          select: {
            passwordHash: true,
          },
        },
      },
    });

    const identity = user?.authIdentities[0];

    if (!user || !identity?.passwordHash) {
      throw new ApiMessageException("INVALID_CREDENTIALS", HttpStatus.UNAUTHORIZED);
    }

    const passwordValid = await this.verifyPassword(
      identity.passwordHash,
      data.password,
    );

    if (!passwordValid) {
      throw new ApiMessageException("INVALID_CREDENTIALS", HttpStatus.UNAUTHORIZED);
    }

    if (!user.emailVerifiedAt) {
      throw new ApiMessageException("EMAIL_NOT_VERIFIED", HttpStatus.UNAUTHORIZED);
    }

    const token = randomBytes(32).toString("hex");
    const tokenHash = this.hashToken(token);

    const expiresAt = new Date(
      Date.now() + 30 * 24 * 60 * 60 * 1000,
    );

    await this.prisma.authSession.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    return {
      token,
      expiresAt,
      user: {
        id: user.id,
        displayName: user.displayName,
        username: user.username,
        email: user.email,
        avatarUrl: user.avatarUrl,
        coverUrl: user.coverUrl,
        bio: user.bio,
        statusMessage: user.statusMessage,
      },
    };
  }
  async createSocialSession(userId: string) {
  const user = await this.prisma.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    throw new ApiMessageException("USER_NOT_FOUND", HttpStatus.UNAUTHORIZED);
  }

  const token = randomBytes(32).toString("hex");
  const tokenHash = this.hashToken(token);

  const expiresAt = new Date(
    Date.now() + 30 * 24 * 60 * 60 * 1000,
  );

  await this.prisma.authSession.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt,
    },
  });

  return {
    token,
    expiresAt,
    user: {
      id: user.id,
      displayName: user.displayName,
      username: user.username,
      email: user.email,
      avatarUrl: user.avatarUrl,
      coverUrl: user.coverUrl,
      bio: user.bio,
      statusMessage: user.statusMessage,
    },
  };
}


  async getCurrentUser(token: string) {
    if (!token) {
      throw new ApiMessageException("SESSION_NOT_FOUND", HttpStatus.UNAUTHORIZED);
    }

    const tokenHash = this.hashToken(token);

    const session = await this.prisma.authSession.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            displayName: true,
            username: true,
            email: true,
            avatarUrl: true,
            coverUrl: true,
            bio: true,
            statusMessage: true,
            emailVerifiedAt: true,
            authIdentities: {
              where: {
                provider: {
                  not: "EMAIL",
                },
              },
              select: {
                id: true,
              },
            },
          },
        },
      },
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      (!session.user.emailVerifiedAt &&
        session.user.authIdentities.length === 0)
    ) {
      throw new ApiMessageException("SESSION_INVALID_OR_EXPIRED", HttpStatus.UNAUTHORIZED);
    }

    await this.prisma.authSession.update({
      where: { id: session.id },
      data: { lastUsedAt: new Date() },
    });

    return {
      user: {
        id: session.user.id,
        displayName: session.user.displayName,
        username: session.user.username,
        email: session.user.email,
        avatarUrl: session.user.avatarUrl,
        coverUrl: session.user.coverUrl,
        bio: session.user.bio,
        statusMessage: session.user.statusMessage,
      },
    };
  }


  async requestPasswordReset(emailInput: string) {
    const email = emailInput.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: { email },
      include: {
        authIdentities: {
          where: { provider: "EMAIL" },
          select: { id: true },
        },
      },
    });

    const genericResponse = {
      success: true,
      message:
        "PASSWORD_RESET_REQUEST_PROCESSED",
    };

    if (
      !user ||
      !user.emailVerifiedAt ||
      user.authIdentities.length === 0
    ) {
      return genericResponse;
    }

    const token = randomBytes(32).toString("hex");
    const tokenHash = this.hashToken(token);

    const expiresAt = new Date(
      Date.now() + 30 * 60 * 1000,
    );

    await this.prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.updateMany({
        where: {
          userId: user.id,
          usedAt: null,
        },
        data: {
          usedAt: new Date(),
        },
      });

      await tx.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
        },
      });
    });

    await this.mailService.sendPasswordResetEmail(
      email,
      token,
    );

    return genericResponse;
  }

  async resetPassword(token: string, newPassword: string) {
    if (!token || token.length !== 64) {
      throw new ApiMessageException("INVALID_RESET_TOKEN", HttpStatus.BAD_REQUEST);
    }

    const tokenHash = this.hashToken(token);
    const now = new Date();

    const resetToken =
      await this.prisma.passwordResetToken.findUnique({
        where: { tokenHash },
      });

    if (
      !resetToken ||
      resetToken.usedAt ||
      resetToken.expiresAt <= now
    ) {
      throw new ApiMessageException("RESET_LINK_INVALID_OR_EXPIRED", HttpStatus.BAD_REQUEST);
    }

    const passwordHash = await this.hashPassword(newPassword);

    await this.prisma.$transaction(async (tx) => {
      const result = await tx.passwordResetToken.updateMany({
        where: {
          id: resetToken.id,
          usedAt: null,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });

      if (result.count !== 1) {
        throw new ApiMessageException("RESET_LINK_INVALID_OR_USED", HttpStatus.BAD_REQUEST);
      }

      await tx.authIdentity.updateMany({
        where: {
          userId: resetToken.userId,
          provider: "EMAIL",
        },
        data: { passwordHash },
      });

      await tx.authSession.updateMany({
        where: {
          userId: resetToken.userId,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });
    });

    return {
      success: true,
      message: "PASSWORD_RESET_SUCCESSFULLY",
    };
  }

  async logout(token: string) {
    if (!token) {
      return { success: true };
    }

    const tokenHash = this.hashToken(token);

    await this.prisma.authSession.updateMany({
      where: {
        tokenHash,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    return { success: true };
  }
}


