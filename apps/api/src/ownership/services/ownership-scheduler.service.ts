import { Injectable, Logger } from "@nestjs/common";
import { Cron, CronExpression } from "@nestjs/schedule";
import { PrismaService } from "../../database/prisma.service";
import { MailService } from "../../mail/mail.service";

@Injectable()
export class OwnershipSchedulerService {
  private readonly logger = new Logger(OwnershipSchedulerService.name);

  constructor(private readonly prisma: PrismaService, private readonly mailService: MailService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async processVoluntaryTransfer(): Promise<void> {
    try {
      const notification = await this.prisma.$transaction(async (tx) => {
        const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "PlatformOwnership"
          WHERE "id" = 'platform'
          FOR UPDATE
        `;

        if (lockedRows.length === 0) {
          this.logger.error("Platform ownership singleton row is missing; scheduler cannot acquire ownership lock");
          return;
        }

        const ownership = await tx.platformOwnership.findUnique({
          where: { id: "platform" },
          select: {
            primaryOwnerId: true,
            activeProcessType: true,
            activeProcessId: true,
            primaryOwner: {
              select: {
                id: true,
                userId: true,
                type: true,
                status: true,
              },
            },
          },
        });

        if (!ownership) {
          this.logger.error("Platform ownership singleton is missing after acquiring its lock");
          return;
        }

        if (ownership.activeProcessType !== "VOLUNTARY_TRANSFER") return;

        if (!ownership.activeProcessId) {
          this.logger.error("Voluntary transfer process is active without an activeProcessId; lock preserved");
          return;
        }

        const transfer = await tx.ownershipTransfer.findUnique({
          where: { id: ownership.activeProcessId },
          select: {
            id: true,
            type: true,
            status: true,
            fromOwnerId: true,
            toOwnerId: true,
            actorUserId: true,
            reason: true,
            scheduledAt: true,
            toOwner: {
              select: {
                user: { select: { displayName: true } },
              },
            },
          },
        });

        if (
          !transfer ||
          transfer.type !== "VOLUNTARY" ||
          transfer.status !== "PENDING" ||
          !transfer.scheduledAt
        ) {
          this.logger.error(
            `Active voluntary transfer reference is inconsistent (id: ${ownership.activeProcessId}); lock preserved`,
          );
          return;
        }

        const databaseClock = await tx.$queryRaw<Array<{ now: Date }>>`
          SELECT clock_timestamp() AS "now"
        `;

        if (databaseClock.length === 0 || !databaseClock[0]?.now) {
          this.logger.error("Database clock query returned no timestamp; transfer lock preserved");
          return;
        }


        const target = await tx.platformOwner.findUnique({
          where: { id: transfer.toOwnerId },
          select: {
            id: true,
            userId: true,
            type: true,
            status: true,
          },
        });

        const currentPrimary = ownership.primaryOwner;

        if (!currentPrimary) {
          this.logger.error("Current primary owner relation is missing; transfer lock preserved");
          return;
        }

        if (
          ownership.primaryOwnerId !== transfer.fromOwnerId ||
          currentPrimary.id !== transfer.fromOwnerId ||
          currentPrimary.type !== "PRIMARY_OWNER" ||
          currentPrimary.status !== "ACTIVE"
        ) {
          const cancellation = await tx.ownershipTransfer.updateMany({
            where: {
              id: transfer.id,
              type: "VOLUNTARY",
              status: "PENDING",
              fromOwnerId: transfer.fromOwnerId,
              toOwnerId: transfer.toOwnerId,
              scheduledAt: transfer.scheduledAt,
            },
            data: {
              status: "CANCELLED",
              cancelledAt: databaseClock[0].now,
              cancellationReason: "Current primary owner is no longer eligible",
            },
          });

          if (cancellation.count !== 1) {
            this.logger.error(`Failed to cancel voluntary transfer ${transfer.id}; transfer lock preserved`);
            return;
          }

          await tx.platformOwnership.update({
            where: { id: "platform" },
            data: { activeProcessType: "NONE", activeProcessId: null },
          });

          await tx.auditLog.create({
            data: {
              actorUserId: null,
              action: "OWNERSHIP_TRANSFER_AUTO_CANCELLED",
              entityType: "OwnershipTransfer",
              entityId: transfer.id,
              metadata: {
                reason: "Current primary owner is no longer eligible",
                executedBy: "SYSTEM_SCHEDULER",
              },
            },
          });
          const owners = await tx.platformOwner.findMany({
            where: { removedAt: null },
            select: { user: { select: { email: true, displayName: true } } },
          });
          const recipients = owners.flatMap(({ user }) =>
            user.email?.trim() ? [{ email: user.email, name: user.displayName }] : [],
          );
          return {
            event: "TRANSFER_AUTO_CANCELLED" as const,
            targetName: transfer.toOwner.user.displayName,
            scheduledAt: transfer.scheduledAt,
            reason: "Current primary owner is no longer eligible",
            recipients,
          };
        }

        if (
          !target ||
          target.type !== "OWNER" ||
          target.status !== "ACTIVE" ||
          target.userId === currentPrimary.userId
        ) {
          const cancellationReason = "Target owner is no longer eligible";

          const cancellation = await tx.ownershipTransfer.updateMany({
            where: {
              id: transfer.id,
              type: "VOLUNTARY",
              status: "PENDING",
              fromOwnerId: transfer.fromOwnerId,
              toOwnerId: transfer.toOwnerId,
              scheduledAt: transfer.scheduledAt,
            },
            data: {
              status: "CANCELLED",
              cancelledAt: databaseClock[0].now,
              cancellationReason,
            },
          });

          if (cancellation.count !== 1) {
            this.logger.error(`Failed to cancel voluntary transfer ${transfer.id}; transfer lock preserved`);
            return;
          }

          await tx.platformOwnership.update({
            where: { id: "platform" },
            data: { activeProcessType: "NONE", activeProcessId: null },
          });

          await tx.auditLog.create({
            data: {
              actorUserId: null,
              action: "OWNERSHIP_TRANSFER_AUTO_CANCELLED",
              entityType: "OwnershipTransfer",
              entityId: transfer.id,
              before: { targetOwnerId: transfer.toOwnerId },
              after: { status: "CANCELLED" },
              metadata: {
                reason: cancellationReason,
                executedBy: "SYSTEM_SCHEDULER",
              },
            },
          });
          const owners = await tx.platformOwner.findMany({
            where: { removedAt: null },
            select: { user: { select: { email: true, displayName: true } } },
          });
          const recipients = owners.flatMap(({ user }) =>
            user.email?.trim() ? [{ email: user.email, name: user.displayName }] : [],
          );
          return {
            event: "TRANSFER_AUTO_CANCELLED" as const,
            targetName: transfer.toOwner.user.displayName,
            scheduledAt: transfer.scheduledAt,
            reason: cancellationReason,
            recipients,
          };
        }

        if (transfer.scheduledAt.getTime() > databaseClock[0].now.getTime()) return null;

        const completedAt = databaseClock[0].now;

        const completion = await tx.ownershipTransfer.updateMany({
          where: {
              id: transfer.id,
              type: "VOLUNTARY",
              status: "PENDING",
              fromOwnerId: transfer.fromOwnerId,
              toOwnerId: transfer.toOwnerId,
              scheduledAt: transfer.scheduledAt,
            },
          data: { status: "COMPLETED", completedAt },
        });

        if (completion.count !== 1) {
          this.logger.error(`Failed to complete voluntary transfer ${transfer.id}; transfer lock preserved`);
          return;
        }

        await tx.platformOwner.update({
          where: { id: currentPrimary.id },
          data: { type: "OWNER" },
        });

        await tx.platformOwner.update({
          where: { id: target.id },
          data: { type: "PRIMARY_OWNER" },
        });

        await tx.platformOwnership.update({
          where: { id: "platform" },
          data: {
            primaryOwnerId: target.id,
            activeProcessType: "NONE",
            activeProcessId: null,
          },
        });


        await tx.ownershipHistory.create({
          data: {
            ownerId: currentPrimary.id,
            action: "ROLE_CHANGED",
            previousType: "PRIMARY_OWNER",
            newType: "OWNER",
            reason: transfer.reason,
            actorUserId: transfer.actorUserId,
            metadata: {
              transferId: transfer.id,
              executedBy: "SYSTEM_SCHEDULER",
            },
          },
        });

        await tx.ownershipHistory.create({
          data: {
            ownerId: target.id,
            action: "ROLE_CHANGED",
            previousType: "OWNER",
            newType: "PRIMARY_OWNER",
            reason: transfer.reason,
            actorUserId: transfer.actorUserId,
            metadata: {
              transferId: transfer.id,
              executedBy: "SYSTEM_SCHEDULER",
            },
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: transfer.actorUserId,
            action: "OWNERSHIP_TRANSFER_COMPLETED",
            entityType: "OwnershipTransfer",
            entityId: transfer.id,
            before: { primaryOwnerId: currentPrimary.id },
            after: { primaryOwnerId: target.id, status: "COMPLETED" },
            metadata: {
              reason: transfer.reason,
              executedBy: "SYSTEM_SCHEDULER",
              completedAt: completedAt.toISOString(),
            },
          },
        });

        const owners = await tx.platformOwner.findMany({
          where: { removedAt: null },
          select: { user: { select: { email: true, displayName: true } } },
        });
        const recipients = owners.flatMap(({ user }) =>
          user.email?.trim() ? [{ email: user.email, name: user.displayName }] : [],
        );
        return {
          event: "TRANSFER_COMPLETED" as const,
          targetName: transfer.toOwner.user.displayName,
          scheduledAt: transfer.scheduledAt,
          reason: transfer.reason,
          recipients,
        };
      });

      if (notification) {
        await this.notifyOwnershipMembers(notification.recipients, {
          event: notification.event,
          targetName: notification.targetName,
          scheduledAt: notification.scheduledAt,
          reason: notification.reason,
        });
      }
    } catch (error) {
      this.logger.error(
        "Failed to process scheduled ownership transfer",
        error instanceof Error ? error.stack : String(error),
      );
    }
  }




  private async notifyOwnershipMembers(
    recipients: Array<{ email: string; name: string }>,
    details: {
      event: "TRANSFER_COMPLETED" | "TRANSFER_AUTO_CANCELLED";
      targetName: string;
      scheduledAt: Date | null;
      reason?: string;
    },
  ): Promise<void> {
    const uniqueRecipients = Array.from(
      new Map(
        recipients
          .filter((recipient) => recipient.email.trim())
          .map((recipient) => [recipient.email.toLowerCase(), recipient]),
      ).values(),
    );

    const results = await Promise.allSettled(
      uniqueRecipients.map((recipient) =>
        this.mailService.sendOwnershipNotification(recipient.email, {
          ...details,
          recipientName: recipient.name,
        }),
      ),
    );

    results.forEach((result) => {
      if (result.status === "rejected") {
        this.logger.error(
          "Ownership notification delivery failed",
          result.reason instanceof Error ? result.reason.stack : String(result.reason),
        );
      }
    });
  }
}
