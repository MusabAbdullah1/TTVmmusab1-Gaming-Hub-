
import {
  Injectable,
  InternalServerErrorException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Resend } from "resend";

@Injectable()
export class MailService {
  private resend: Resend | null = null;

  constructor() {
    const apiKey = process.env.RESEND_API_KEY;

    if (apiKey) {
      this.resend = new Resend(apiKey);
    }
  }

  async sendVerificationEmail(
    email: string,
    token: string,
  ): Promise<void> {
    if (!this.resend) {
      throw new ServiceUnavailableException(
        "Email service is not configured",
      );
    }

    const appUrl = process.env.WEB_ORIGIN;
    const from = process.env.MAIL_FROM;

    if (!appUrl || !from) {
      throw new ServiceUnavailableException(
        "Email settings are incomplete",
      );
    }

    const verificationUrl =
      `${appUrl}/verify-email?token=${encodeURIComponent(token)}`;

    const { error } = await this.resend.emails.send({
      from,
      to: email,
      subject: "Confirm your Gaming Hub account",

      text: `
تأكيد البريد الإلكتروني

اضغط على الرابط التالي لتأكيد بريدك الإلكتروني:

${verificationUrl}

إذا لم تطلب إنشاء حساب، يمكنك تجاهل هذه الرسالة.
      `,

      html: `
        <div dir="rtl" style="font-family: Arial, sans-serif; color: #222;">
          <h2>تأكيد البريد الإلكتروني</h2>

          <p>اضغط على الرابط التالي لتأكيد بريدك الإلكتروني:</p>

          <p>
            <a href="${verificationUrl}"
               style="display: inline-block; padding: 12px 24px; background: #c6a96b; color: #171717; text-decoration: none; border-radius: 8px;">
              تأكيد البريد الإلكتروني
            </a>
          </p>

          <p>إذا لم يعمل الزر، انسخ الرابط التالي وافتحه في المتصفح:</p>

          <p dir="ltr" style="word-break: break-all;">
            <a href="${verificationUrl}">
              ${verificationUrl}
            </a>
          </p>

          <p>إذا لم تطلب إنشاء حساب، يمكنك تجاهل هذه الرسالة.</p>
        </div>
      `,
    });

    if (error) {
      throw new InternalServerErrorException(
        "Failed to send verification email",
      );
    }
  }

  async sendPasswordResetEmail(
    email: string,
    token: string,
  ): Promise<void> {
    if (!this.resend) {
      throw new ServiceUnavailableException(
        "Email service is not configured",
      );
    }

    const appUrl = process.env.WEB_ORIGIN;
    const from = process.env.MAIL_FROM;

    if (!appUrl || !from) {
      throw new ServiceUnavailableException(
        "Email settings are incomplete",
      );
    }

    const resetUrl =
      `${appUrl}/reset-password?token=${encodeURIComponent(token)}`;

    const { error } = await this.resend.emails.send({
      from,
      to: email,
      subject: "Reset your Gaming Hub password",

      text: `
إعادة تعيين كلمة المرور

اضغط على الرابط التالي لإنشاء كلمة مرور جديدة:

${resetUrl}

الرابط صالح لمدة 30 دقيقة ولمرة واحدة.
إذا لم تطلب إعادة تعيين كلمة المرور، تجاهل هذه الرسالة.
      `,

      html: `
        <div dir="rtl" style="font-family: Arial, sans-serif; color: #222;">
          <h2>إعادة تعيين كلمة المرور</h2>
          <p>اضغط على الزر لإنشاء كلمة مرور جديدة:</p>
          <p>
            <a href="${resetUrl}"
               style="display: inline-block; padding: 12px 24px; background: #c6a66b; color: #171717; text-decoration: none; border-radius: 8px;">
              تغيير كلمة المرور
            </a>
          </p>
          <p>الرابط صالح لمدة 30 دقيقة ولمرة واحدة.</p>
          <p>إذا لم تطلب ذلك، يمكنك تجاهل الرسالة.</p>
        </div>
      `,
    });

    if (error) {
      console.error("Resend password reset error:", error);
      throw new InternalServerErrorException(
        "Failed to send password reset email",
      );
    }
  }


  async sendOwnershipNotification(
    email: string,
    details: {
      event: "TRANSFER_REQUESTED" | "TRANSFER_CANCELLED" | "TRANSFER_COMPLETED" | "TRANSFER_AUTO_CANCELLED";
      recipientName: string;
      targetName: string;
      scheduledAt: Date | null;
      reason?: string;
    },
  ): Promise<void> {
    if (!this.resend) {
      throw new ServiceUnavailableException("Email service is not configured");
    }

    const from = process.env.MAIL_FROM;
    if (!from) {
      throw new ServiceUnavailableException("Email settings are incomplete");
    }

    const subjects = {
      TRANSFER_REQUESTED: "Gaming Hub ownership transfer requested",
      TRANSFER_CANCELLED: "Gaming Hub ownership transfer cancelled",
      TRANSFER_COMPLETED: "Gaming Hub ownership transfer completed",
      TRANSFER_AUTO_CANCELLED: "Gaming Hub ownership transfer automatically cancelled",
    };

    const messages = {
      TRANSFER_REQUESTED: "A platform ownership transfer has been requested.",
      TRANSFER_CANCELLED: "A platform ownership transfer was cancelled.",
      TRANSFER_COMPLETED: "A platform ownership transfer has been completed.",
      TRANSFER_AUTO_CANCELLED: "A pending platform ownership transfer was automatically cancelled because an eligibility condition was no longer met.",
    };

    const text = [
      "Gaming Hub — Ownership Notification",
      "",
      `Hello ${details.recipientName},`,
      "",
      messages[details.event],
      `Target owner: ${details.targetName}`,
      ...(details.scheduledAt ? [`Scheduled transfer time (UTC): ${details.scheduledAt.toISOString()}`] : []),
      ...(details.reason ? [`Reason: ${details.reason}`] : []),
      "",
      "This is an automated platform security notification.",
    ].join("\n");

    const { error } = await this.resend.emails.send({
      from,
      to: email,
      subject: subjects[details.event],
      text,
    });

    if (error) {
      console.error("Resend ownership notification error:", error);
      throw new InternalServerErrorException(
        "Failed to send ownership notification",
      );
    }
  }
}
