
import { Injectable } from "@nestjs/common";
import { PrismaService } from "../database/prisma.service";
import { randomBytes, createHash } from "node:crypto";

@Injectable()
export class GuestsService {
  private readonly SESSION_DURATION_DAYS = 30;

  constructor(private readonly prisma: PrismaService) {}

  // تشفير بصمة رمز الجلسة باستخدام SHA-256
  private hashToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  // إنشاء رمز عشوائي آمن للجلسة
  private generateToken(): string {
    return randomBytes(32).toString("hex");
  }

  // إنشاء جلسة ضيف جديدة
  async createGuest(displayName: string) {
    const token = this.generateToken();
    const tokenHash = this.hashToken(token);

    const expiresAt = new Date();
    expiresAt.setDate(
      expiresAt.getDate() + this.SESSION_DURATION_DAYS,
    );

    const guest = await this.prisma.guestSession.create({
      data: {
        displayName,
        tokenHash,
        expiresAt,
      },
      select: {
        id: true,
        displayName: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    return {
      guest,
      token,
    };
  }

  // استرجاع جلسة الضيف باستخدام رمز الجلسة
  async findGuestByToken(token: string) {
    const tokenHash = this.hashToken(token);

    const guest = await this.prisma.guestSession.findUnique({
      where: {
        tokenHash,
      },
      select: {
        id: true,
        displayName: true,
        userId: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    if (!guest) {
      return null;
    }

    // التحقق من انتهاء صلاحية الجلسة
    if (guest.expiresAt <= new Date()) {
      await this.prisma.guestSession.delete({
        where: {
          id: guest.id,
        },
      });

      return null;
    }

    return guest;
  }
    async deleteGuestSession(token: string) {
    const tokenHash = this.hashToken(token);

    await this.prisma.guestSession.deleteMany({
      where: {
        tokenHash,
      },
    });

    return { success: true };
  }
}
