import { Injectable, HttpStatus } from "@nestjs/common";
import { ApiMessageException } from "../../common/i18n/api-message.exception";
import { PrismaService } from "../../database/prisma.service";
import { AuthService } from "../../auth/auth.service";
import { MailService } from "../../mail/mail.service";
import { AppointOwnerDto } from "../dto/appoint-owner.dto";
import { RemoveOwnerDto } from "../dto/remove-owner.dto";
import { OwnerStatusChangeDto } from "../dto/owner-status-change.dto";
import { AssignBackupOwnerDto } from "../dto/assign-backup-owner.dto";
import { RequestOwnershipTransferDto } from "../dto/request-ownership-transfer.dto";
import { CancelOwnershipTransferDto } from "../dto/cancel-ownership-transfer.dto";

@Injectable()
export class OwnershipService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly mailService: MailService,
  ) {}

  async verifyPrimaryOwnerPassword(
    userId: string,
    password: string,
    operation: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<void> {
    const result = await this.prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "PlatformOwnership"
        WHERE "id" = 'platform'
        FOR UPDATE
      `;

      if (lockedRows.length === 0) {
        throw new ApiMessageException("PRIMARY_OWNER_ACCESS_REQUIRED", HttpStatus.FORBIDDEN);
      }

      const ownership = await tx.platformOwnership.findUnique({
        where: { id: "platform" },
        select: {
          primaryOwner: {
            select: { userId: true, type: true, status: true },
          },
        },
      });

      if (
        !ownership ||
        ownership.primaryOwner.userId !== userId ||
        ownership.primaryOwner.type !== "PRIMARY_OWNER" ||
        ownership.primaryOwner.status !== "ACTIVE"
      ) {
        throw new ApiMessageException("PRIMARY_OWNER_ACCESS_REQUIRED", HttpStatus.FORBIDDEN);
      }

      const [{ now }] = await tx.$queryRaw<Array<{ now: Date }>>`
        SELECT clock_timestamp() AS "now"
      `;

      const latestBoundary = await tx.ownershipVerificationAttempt.findFirst({
        where: {
          userId,
          type: "PASSWORD_REAUTH",
          status: { in: ["SUCCEEDED", "LOCKED"] },
        },
        orderBy: [{ attemptedAt: "desc" }, { id: "desc" }],
        select: { status: true, attemptedAt: true, context: true },
      });

      if (latestBoundary?.status === "LOCKED") {
        const context = latestBoundary.context;
        const lockUntilValue =
          context &&
          typeof context === "object" &&
          !Array.isArray(context) &&
          "lockUntil" in context
            ? context.lockUntil
            : undefined;

        const lockUntil =
          typeof lockUntilValue === "string"
            ? new Date(lockUntilValue)
            : null;

        if (!lockUntil || Number.isNaN(lockUntil.getTime())) {
          return { kind: "LOCKED" as const };
        }

        if (lockUntil > now) {
          await tx.ownershipVerificationAttempt.create({
            data: {
              userId,
              type: "PASSWORD_REAUTH",
              status: "LOCKED",
              attemptedAt: now,
              context: {
                operation,
                lockUntil: lockUntil.toISOString(),
                trigger: "ACTIVE_LOCK",
              },
              ipAddress,
              userAgent,
            },
          });

          return { kind: "LOCKED" as const };
        }
      }

      const failedAttempts = await tx.ownershipVerificationAttempt.count({
        where: {
          userId,
          type: "PASSWORD_REAUTH",
          status: "FAILED",
          ...(latestBoundary
            ? { attemptedAt: { gt: latestBoundary.attemptedAt } }
            : {}),
        },
      });

      const passwordValid = await this.authService.verifyUserPassword(
        userId,
        password,
      );

      if (passwordValid) {
        await tx.ownershipVerificationAttempt.create({
          data: {
            userId,
            type: "PASSWORD_REAUTH",
            status: "SUCCEEDED",
          attemptedAt: now,
            context: { operation },
            ipAddress,
            userAgent,
          },
        });

        return { kind: "SUCCESS" as const };
      }

      await tx.ownershipVerificationAttempt.create({
        data: {
          userId,
          type: "PASSWORD_REAUTH",
          status: "FAILED",
          attemptedAt: now,
          context: { operation },
          ipAddress,
          userAgent,
        },
      });

      if (failedAttempts + 1 >= 5) {
        const lockUntil = new Date(now.getTime() + 30 * 60 * 1000);

        await tx.ownershipVerificationAttempt.create({
          data: {
            userId,
            type: "PASSWORD_REAUTH",
            status: "LOCKED",
          attemptedAt: now,
            context: {
              operation,
              lockUntil: lockUntil.toISOString(),
              trigger: "FIVE_FAILED_ATTEMPTS",
            },
            ipAddress,
            userAgent,
          },
        });

        return { kind: "LOCKED" as const };
      }

      return { kind: "INVALID" as const };
    });

    if (result.kind === "LOCKED") {
      throw new ApiMessageException("OWNERSHIP_PASSWORD_LOCKED", HttpStatus.TOO_MANY_REQUESTS);
    }

    if (result.kind === "INVALID") {
      throw new ApiMessageException("OWNERSHIP_PASSWORD_INVALID", HttpStatus.UNAUTHORIZED);
    }
  }
  async getOwnershipStatus() {
    const ownership = await this.prisma.platformOwnership.findUnique({
      where: { id: "platform" },
      select: {
        activeProcessType: true,
        primaryOwner: {
          select: {
            id: true,
            type: true,
            status: true,
            appointedAt: true,
            user: {
              select: { id: true, displayName: true, username: true },
            },
          },
        },
        backupOwner: {
          select: {
            id: true,
            type: true,
            status: true,
            appointedAt: true,
            user: {
              select: { id: true, displayName: true, username: true },
            },
          },
        },
      },
    });

    if (!ownership) {
      throw new ApiMessageException("OWNERSHIP_NOT_INITIALIZED", HttpStatus.NOT_FOUND);
    }

    return {
      primaryOwner: ownership.primaryOwner,
      backupOwner: ownership.backupOwner,
      activeProcessType: ownership.activeProcessType,
      hasActiveProcess: ownership.activeProcessType !== "NONE",
    };
  }

  async appointOwner(
    actorUserId: string,
    input: AppointOwnerDto,
    ipAddress?: string,
    userAgent?: string,
  ) {
    const targetUserId = input.userId.trim();
    const reason = input.reason.trim();

    if (!targetUserId) {
      throw new ApiMessageException("OWNERSHIP_TARGET_USER_NOT_SPECIFIED", HttpStatus.NOT_FOUND);
    }

    if (targetUserId === actorUserId) {
      throw new ApiMessageException("OWNER_SELF_APPOINTMENT_FORBIDDEN", HttpStatus.FORBIDDEN);
    }

    if (reason.length < 10) {
      throw new ApiMessageException("OWNERSHIP_REASON_TOO_SHORT", HttpStatus.CONFLICT);
    }

    await this.verifyPrimaryOwnerPassword(actorUserId, input.password, "APPOINT_OWNER", ipAddress, userAgent);

    return this.prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "PlatformOwnership"
        WHERE "id" = 'platform'
        FOR UPDATE
      `;

      if (lockedRows.length === 0) {
        throw new ApiMessageException("OWNERSHIP_NOT_INITIALIZED", HttpStatus.NOT_FOUND);
      }

      const ownership = await tx.platformOwnership.findUnique({
        where: { id: "platform" },
        select: {
          activeProcessType: true,
          primaryOwner: {
            select: { userId: true, type: true, status: true },
          },
        },
      });

      if (
        !ownership ||
        ownership.primaryOwner.userId !== actorUserId ||
        ownership.primaryOwner.type !== "PRIMARY_OWNER" ||
        ownership.primaryOwner.status !== "ACTIVE"
      ) {
        throw new ApiMessageException("PRIMARY_OWNER_ACCESS_REQUIRED", HttpStatus.FORBIDDEN);
      }

      if (ownership.activeProcessType !== "NONE") {
        throw new ApiMessageException("OWNERSHIP_PROCESS_ACTIVE", HttpStatus.CONFLICT);
      }

      const targetUser = await tx.user.findUnique({
        where: { id: targetUserId },
        select: { id: true },
      });

      if (!targetUser) {
        throw new ApiMessageException("OWNERSHIP_TARGET_USER_NOT_FOUND", HttpStatus.NOT_FOUND);
      }

      const existingMembership = await tx.platformOwner.findFirst({
        where: {
          userId: targetUserId,
          status: { in: ["ACTIVE", "SUSPENDED"] },
        },
        select: { id: true, status: true },
      });

      if (existingMembership?.status === "ACTIVE") {
        throw new ApiMessageException("OWNER_ALREADY_ACTIVE", HttpStatus.CONFLICT);
      }

      if (existingMembership?.status === "SUSPENDED") {
        throw new ApiMessageException("OWNER_MEMBERSHIP_SUSPENDED", HttpStatus.CONFLICT);
      }

      const owner = await tx.platformOwner.create({
        data: {
          userId: targetUserId,
          type: "OWNER",
          status: "ACTIVE",
        },
        select: {
          id: true,
          userId: true,
          type: true,
          status: true,
          appointedAt: true,
          user: {
            select: { id: true, displayName: true, username: true },
          },
        },
      });

      await tx.ownershipHistory.create({
        data: {
          ownerId: owner.id,
          action: "APPOINTED",
          newType: "OWNER",
          reason,
          actorUserId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: "OWNERSHIP_OWNER_APPOINTED",
          entityType: "PlatformOwner",
          entityId: owner.id,
          after: {
            ownerId: owner.id,
            userId: owner.userId,
            type: owner.type,
            status: owner.status,
          },
          metadata: { reason },
          ipAddress,
          userAgent,
        },
      });

      return owner;
    });
  }

  async removeOwner(
    actorUserId: string,
    input: RemoveOwnerDto,
    ipAddress?: string,
    userAgent?: string,
  ) {
    const ownerId = input.ownerId.trim();
    const reason = input.reason.trim();

    if (!ownerId) {
      throw new ApiMessageException("OWNERSHIP_OWNER_NOT_SPECIFIED", HttpStatus.NOT_FOUND);
    }

    if (reason.length < 10) {
      throw new ApiMessageException("OWNERSHIP_REASON_TOO_SHORT", HttpStatus.CONFLICT);
    }

    await this.verifyPrimaryOwnerPassword(actorUserId, input.password, "REMOVE_OWNER", ipAddress, userAgent);

    return this.prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "PlatformOwnership"
        WHERE "id" = 'platform'
        FOR UPDATE
      `;

      if (lockedRows.length === 0) {
        throw new ApiMessageException("OWNERSHIP_NOT_INITIALIZED", HttpStatus.NOT_FOUND);
      }

      const ownership = await tx.platformOwnership.findUnique({
        where: { id: "platform" },
        select: {
          activeProcessType: true,
          primaryOwner: {
            select: { userId: true, type: true, status: true },
          },
          backupOwnerId: true,
        },
      });

      if (
        !ownership ||
        ownership.primaryOwner.userId !== actorUserId ||
        ownership.primaryOwner.type !== "PRIMARY_OWNER" ||
        ownership.primaryOwner.status !== "ACTIVE"
      ) {
        throw new ApiMessageException("PRIMARY_OWNER_ACCESS_REQUIRED", HttpStatus.FORBIDDEN);
      }

      if (ownership.activeProcessType !== "NONE") {
        throw new ApiMessageException("OWNERSHIP_PROCESS_ACTIVE", HttpStatus.CONFLICT);
      }

      const target = await tx.platformOwner.findUnique({
        where: { id: ownerId },
        select: {
          id: true,
          userId: true,
          type: true,
          status: true,
        },
      });

      if (!target) {
        throw new ApiMessageException("OWNER_MEMBERSHIP_NOT_FOUND", HttpStatus.NOT_FOUND);
      }

      if (target.userId === actorUserId) {
        throw new ApiMessageException("OWNER_SELF_REMOVAL_FORBIDDEN", HttpStatus.FORBIDDEN);
      }

      if (target.type === "PRIMARY_OWNER") {
        throw new ApiMessageException("PRIMARY_OWNER_REMOVAL_REQUIRES_TRANSFER", HttpStatus.FORBIDDEN);
      }

      if (target.status !== "ACTIVE") {
        throw new ApiMessageException("OWNER_MEMBERSHIP_NOT_ACTIVE", HttpStatus.CONFLICT);
      }

      if (target.type === "BACKUP_OWNER") {
        if (ownership.backupOwnerId !== target.id) {
          throw new ApiMessageException("BACKUP_OWNER_REFERENCE_INCONSISTENT", HttpStatus.CONFLICT);
        }

        await tx.platformOwnership.update({
          where: { id: "platform" },
          data: { backupOwnerId: null },
        });

        await tx.backupOwnerHistory.create({
          data: {
            ownerId: null,
            action: "UNASSIGNED",
            previousOwnerId: target.id,
            reason,
            actorUserId,
          },
        });
      }

      const [{ now: removedAt }] = await tx.$queryRaw<Array<{ now: Date }>>`
        SELECT clock_timestamp() AS "now"
      `;

      const removedOwner = await tx.platformOwner.update({
        where: { id: target.id },
        data: {
          status: "REMOVED",
          removedAt,
        },
        select: {
          id: true,
          userId: true,
          type: true,
          status: true,
          appointedAt: true,
          removedAt: true,
          user: {
            select: { id: true, displayName: true, username: true },
          },
        },
      });

      await tx.ownershipHistory.create({
        data: {
          ownerId: target.id,
          action: "REMOVED",
          previousType: target.type,
          reason,
          actorUserId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: "OWNERSHIP_OWNER_REMOVED",
          entityType: "PlatformOwner",
          entityId: target.id,
          before: {
            id: target.id,
            userId: target.userId,
            type: target.type,
            status: target.status,
          },
          after: {
            id: removedOwner.id,
            userId: removedOwner.userId,
            type: removedOwner.type,
            status: removedOwner.status,
          },
          metadata: { reason },
          ipAddress,
          userAgent,
        },
      });

      return removedOwner;
    });
  }
  async suspendOwner(
    actorUserId: string,
    input: OwnerStatusChangeDto,
    ipAddress?: string,
    userAgent?: string,
  ) {
    const ownerId = input.ownerId.trim();
    const reason = input.reason.trim();

    if (!ownerId) {
      throw new ApiMessageException("OWNERSHIP_OWNER_NOT_SPECIFIED", HttpStatus.NOT_FOUND);
    }
    if (reason.length < 10) {
      throw new ApiMessageException("OWNERSHIP_REASON_TOO_SHORT", HttpStatus.CONFLICT);
    }

    await this.verifyPrimaryOwnerPassword(actorUserId, input.password, "SUSPEND_OWNER", ipAddress, userAgent);

    return this.prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "PlatformOwnership"
        WHERE "id" = 'platform'
        FOR UPDATE
      `;

      if (lockedRows.length === 0) {
        throw new ApiMessageException("OWNERSHIP_NOT_INITIALIZED", HttpStatus.NOT_FOUND);
      }

      const ownership = await tx.platformOwnership.findUnique({
        where: { id: "platform" },
        select: {
          activeProcessType: true,
          primaryOwner: {
            select: { userId: true, type: true, status: true },
          },
          backupOwnerId: true,
        },
      });

      if (
        !ownership ||
        ownership.primaryOwner.userId !== actorUserId ||
        ownership.primaryOwner.type !== "PRIMARY_OWNER" ||
        ownership.primaryOwner.status !== "ACTIVE"
      ) {
        throw new ApiMessageException("PRIMARY_OWNER_ACCESS_REQUIRED", HttpStatus.FORBIDDEN);
      }

      if (ownership.activeProcessType !== "NONE") {
        throw new ApiMessageException("OWNERSHIP_PROCESS_ACTIVE", HttpStatus.CONFLICT);
      }

      const target = await tx.platformOwner.findUnique({
        where: { id: ownerId },
        select: { id: true, userId: true, type: true, status: true },
      });

      if (!target) {
        throw new ApiMessageException("OWNER_MEMBERSHIP_NOT_FOUND", HttpStatus.NOT_FOUND);
      }
      if (target.userId === actorUserId || target.type === "PRIMARY_OWNER") {
        throw new ApiMessageException("PRIMARY_OWNER_SUSPENSION_FORBIDDEN", HttpStatus.FORBIDDEN);
      }
      if (target.status !== "ACTIVE") {
        throw new ApiMessageException("OWNER_MEMBERSHIP_NOT_ACTIVE", HttpStatus.CONFLICT);
      }
      if (target.type !== "OWNER" && target.type !== "BACKUP_OWNER") {
        throw new ApiMessageException("OWNER_MEMBERSHIP_TYPE_UNSUPPORTED", HttpStatus.CONFLICT);
      }

      if (target.type === "BACKUP_OWNER") {
        if (ownership.backupOwnerId !== target.id) {
          throw new ApiMessageException("BACKUP_OWNER_REFERENCE_INCONSISTENT", HttpStatus.CONFLICT);
        }

        await tx.platformOwnership.update({
          where: { id: "platform" },
          data: { backupOwnerId: null },
        });

        await tx.backupOwnerHistory.create({
          data: {
            ownerId: null,
            action: "UNASSIGNED",
            previousOwnerId: target.id,
            reason,
            actorUserId,
          },
        });
      }

      const [{ now }] = await tx.$queryRaw<Array<{ now: Date }>>`
        SELECT clock_timestamp() AS "now"
      `;

      const suspendedOwner = await tx.platformOwner.update({
        where: { id: target.id },
        data: {
          status: "SUSPENDED",
          type: target.type === "BACKUP_OWNER" ? "OWNER" : target.type,
          suspendedAt: now,
        },
        select: {
          id: true,
          userId: true,
          type: true,
          status: true,
          suspendedAt: true,
          user: {
            select: { id: true, displayName: true, username: true },
          },
        },
      });

      await tx.authSession.updateMany({
        where: {
          userId: target.userId,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });

      await tx.ownershipHistory.create({
        data: {
          ownerId: target.id,
          action: "SUSPENDED",
          previousType: target.type,
          newType: target.type === "BACKUP_OWNER" ? "OWNER" : target.type,
          reason,
          actorUserId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: "OWNERSHIP_OWNER_SUSPENDED",
          entityType: "PlatformOwner",
          entityId: target.id,
          before: {
            id: target.id,
            userId: target.userId,
            type: target.type,
            status: target.status,
          },
          after: {
            id: suspendedOwner.id,
            userId: suspendedOwner.userId,
            type: suspendedOwner.type,
            status: suspendedOwner.status,
          },
          metadata: { reason },
          ipAddress,
          userAgent,
        },
      });

      return suspendedOwner;
    });
  }

  async restoreOwner(
    actorUserId: string,
    input: OwnerStatusChangeDto,
    ipAddress?: string,
    userAgent?: string,
  ) {
    const ownerId = input.ownerId.trim();
    const reason = input.reason.trim();

    if (!ownerId) {
      throw new ApiMessageException("OWNERSHIP_OWNER_NOT_SPECIFIED", HttpStatus.NOT_FOUND);
    }
    if (reason.length < 10) {
      throw new ApiMessageException("OWNERSHIP_REASON_TOO_SHORT", HttpStatus.CONFLICT);
    }

    await this.verifyPrimaryOwnerPassword(actorUserId, input.password, "RESTORE_OWNER", ipAddress, userAgent);

    return this.prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "PlatformOwnership"
        WHERE "id" = 'platform'
        FOR UPDATE
      `;

      if (lockedRows.length === 0) {
        throw new ApiMessageException("OWNERSHIP_NOT_INITIALIZED", HttpStatus.NOT_FOUND);
      }

      const ownership = await tx.platformOwnership.findUnique({
        where: { id: "platform" },
        select: {
          activeProcessType: true,
          primaryOwner: {
            select: { userId: true, type: true, status: true },
          },
        },
      });

      if (
        !ownership ||
        ownership.primaryOwner.userId !== actorUserId ||
        ownership.primaryOwner.type !== "PRIMARY_OWNER" ||
        ownership.primaryOwner.status !== "ACTIVE"
      ) {
        throw new ApiMessageException("PRIMARY_OWNER_ACCESS_REQUIRED", HttpStatus.FORBIDDEN);
      }

      if (ownership.activeProcessType !== "NONE") {
        throw new ApiMessageException("OWNERSHIP_PROCESS_ACTIVE", HttpStatus.CONFLICT);
      }

      const target = await tx.platformOwner.findUnique({
        where: { id: ownerId },
        select: { id: true, userId: true, type: true, status: true },
      });

      if (!target) {
        throw new ApiMessageException("OWNER_MEMBERSHIP_NOT_FOUND", HttpStatus.NOT_FOUND);
      }
      if (target.type === "PRIMARY_OWNER") {
        throw new ApiMessageException("PRIMARY_OWNER_RESTORATION_FORBIDDEN", HttpStatus.FORBIDDEN);
      }
      if (target.status !== "SUSPENDED") {
        throw new ApiMessageException("OWNER_MEMBERSHIP_NOT_SUSPENDED", HttpStatus.CONFLICT);
      }
      if (target.type !== "OWNER" && target.type !== "BACKUP_OWNER") {
        throw new ApiMessageException("OWNER_MEMBERSHIP_TYPE_UNSUPPORTED", HttpStatus.CONFLICT);
      }

      const restoredOwner = await tx.platformOwner.update({
        where: { id: target.id },
        data: {
          status: "ACTIVE",
          suspendedAt: null,
        },
        select: {
          id: true,
          userId: true,
          type: true,
          status: true,
          appointedAt: true,
          suspendedAt: true,
          user: {
            select: { id: true, displayName: true, username: true },
          },
        },
      });

      await tx.ownershipHistory.create({
        data: {
          ownerId: target.id,
          action: "RESTORED",
          previousType: target.type,
          newType: target.type,
          reason,
          actorUserId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: "OWNERSHIP_OWNER_RESTORED",
          entityType: "PlatformOwner",
          entityId: target.id,
          before: {
            id: target.id,
            userId: target.userId,
            type: target.type,
            status: target.status,
          },
          after: {
            id: restoredOwner.id,
            userId: restoredOwner.userId,
            type: restoredOwner.type,
            status: restoredOwner.status,
          },
          metadata: { reason },
          ipAddress,
          userAgent,
        },
      });

      return restoredOwner;
    });
  }

  async assignBackupOwner(
    actorUserId: string,
    input: AssignBackupOwnerDto,
    ipAddress?: string,
    userAgent?: string,
  ) {
    const ownerId = input.ownerId.trim();
    const reason = input.reason.trim();

    if (!ownerId) {
      throw new ApiMessageException("OWNERSHIP_TARGET_OWNER_NOT_SPECIFIED", HttpStatus.NOT_FOUND);
    }

    if (reason.length < 10) {
      throw new ApiMessageException("OWNERSHIP_REASON_TOO_SHORT", HttpStatus.CONFLICT);
    }

    await this.verifyPrimaryOwnerPassword(actorUserId, input.password, "ASSIGN_BACKUP_OWNER", ipAddress, userAgent);

    return this.prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "PlatformOwnership"
        WHERE "id" = 'platform'
        FOR UPDATE
      `;

      if (lockedRows.length === 0) {
        throw new ApiMessageException("OWNERSHIP_NOT_INITIALIZED", HttpStatus.NOT_FOUND);
      }

      const ownership = await tx.platformOwnership.findUnique({
        where: { id: "platform" },
        select: {
          activeProcessType: true,
          primaryOwner: {
            select: { id: true, userId: true, type: true, status: true },
          },
          backupOwner: {
            select: { id: true, userId: true, type: true, status: true },
          },
        },
      });

      if (
        !ownership ||
        ownership.primaryOwner.userId !== actorUserId ||
        ownership.primaryOwner.type !== "PRIMARY_OWNER" ||
        ownership.primaryOwner.status !== "ACTIVE"
      ) {
        throw new ApiMessageException("PRIMARY_OWNER_ACCESS_REQUIRED", HttpStatus.FORBIDDEN);
      }

      if (ownership.activeProcessType !== "NONE") {
        throw new ApiMessageException("OWNERSHIP_PROCESS_ACTIVE", HttpStatus.CONFLICT);
      }

      const target = await tx.platformOwner.findUnique({
        where: { id: ownerId },
        select: {
          id: true,
          userId: true,
          type: true,
          status: true,
        },
      });

      if (!target) {
        throw new ApiMessageException("OWNERSHIP_TARGET_USER_NOT_FOUND", HttpStatus.NOT_FOUND);
      }

      if (target.userId === actorUserId || target.id === ownership.primaryOwner.id) {
        throw new ApiMessageException("BACKUP_OWNER_CANNOT_BE_PRIMARY", HttpStatus.FORBIDDEN);
      }

      if (target.status !== "ACTIVE" || target.type !== "OWNER") {
        throw new ApiMessageException("BACKUP_OWNER_TARGET_INVALID", HttpStatus.CONFLICT);
      }

      const previousBackup = ownership.backupOwner;

      if (previousBackup?.id === target.id) {
        throw new ApiMessageException("BACKUP_OWNER_ALREADY_ASSIGNED", HttpStatus.CONFLICT);
      }

      if (previousBackup) {
        if (
          previousBackup.type !== "BACKUP_OWNER" ||
          previousBackup.status !== "ACTIVE"
        ) {
          throw new ApiMessageException("BACKUP_OWNER_STATE_INCONSISTENT", HttpStatus.CONFLICT);
        }

        await tx.platformOwner.update({
          where: { id: previousBackup.id },
          data: { type: "OWNER" },
        });

        await tx.ownershipHistory.create({
          data: {
            ownerId: previousBackup.id,
            action: "ROLE_CHANGED",
            previousType: "BACKUP_OWNER",
            newType: "OWNER",
            reason,
            actorUserId,
            metadata: { change: "BACKUP_OWNER_REPLACED" },
          },
        });
      }

      const newBackup = await tx.platformOwner.update({
        where: { id: target.id },
        data: { type: "BACKUP_OWNER" },
        include: {
          user: {
            select: { id: true, displayName: true, username: true },
          },
        },
      });

      await tx.platformOwnership.update({
        where: { id: "platform" },
        data: { backupOwnerId: newBackup.id },
      });

      await tx.ownershipHistory.create({
        data: {
          ownerId: newBackup.id,
          action: "ROLE_CHANGED",
          previousType: "OWNER",
          newType: "BACKUP_OWNER",
          reason,
          actorUserId,
          metadata: { change: previousBackup ? "BACKUP_OWNER_REPLACED" : "BACKUP_OWNER_APPOINTED" },
        },
      });

      await tx.backupOwnerHistory.create({
        data: {
          ownerId: newBackup.id,
          action: previousBackup ? "REPLACED" : "APPOINTED",
          previousOwnerId: previousBackup?.id ?? null,
          reason,
          actorUserId,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: previousBackup
            ? "OWNERSHIP_BACKUP_OWNER_REPLACED"
            : "OWNERSHIP_BACKUP_OWNER_APPOINTED",
          entityType: "PlatformOwnership",
          entityId: "platform",
          before: {
            backupOwnerId: previousBackup?.id ?? null,
          },
          after: {
            backupOwnerId: newBackup.id,
            userId: newBackup.userId,
          },
          metadata: { reason },
          ipAddress,
          userAgent,
        },
      });

      return newBackup;
    });

    }

  async requestOwnershipTransfer(
    actorUserId: string,
    input: RequestOwnershipTransferDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<unknown> {
    const targetOwnerId = input.targetOwnerId.trim();
    const reason = input.reason.trim();

    if (!targetOwnerId) {
      throw new ApiMessageException("OWNERSHIP_TARGET_OWNER_NOT_SPECIFIED", HttpStatus.NOT_FOUND);
    }
    if (reason.length < 10) {
      throw new ApiMessageException("OWNERSHIP_REASON_TOO_SHORT", HttpStatus.CONFLICT);
    }

    await this.verifyPrimaryOwnerPassword(actorUserId, input.password, "REQUEST_OWNERSHIP_TRANSFER", ipAddress, userAgent);

    const result = await this.prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "PlatformOwnership"
        WHERE "id" = 'platform'
        FOR UPDATE
      `;

      if (lockedRows.length === 0) {
        throw new ApiMessageException("OWNERSHIP_NOT_INITIALIZED", HttpStatus.NOT_FOUND);
      }

      const ownership = await tx.platformOwnership.findUnique({
        where: { id: "platform" },
        select: {
          primaryOwner: {
            select: { id: true, userId: true, type: true, status: true },
          },
          activeProcessType: true,
          activeProcessId: true,
        },
      });

      if (
        !ownership ||
        ownership.primaryOwner.userId !== actorUserId ||
        ownership.primaryOwner.type !== "PRIMARY_OWNER" ||
        ownership.primaryOwner.status !== "ACTIVE"
      ) {
        throw new ApiMessageException("PRIMARY_OWNER_ACCESS_REQUIRED", HttpStatus.FORBIDDEN);
      }

      if (ownership.activeProcessType !== "NONE" || ownership.activeProcessId !== null) {
        throw new ApiMessageException("OWNERSHIP_TRANSFER_ALREADY_ACTIVE", HttpStatus.CONFLICT);
      }

      const target = await tx.platformOwner.findUnique({
        where: { id: targetOwnerId },
        select: {
          id: true,
          userId: true,
          type: true,
          status: true,
          user: { select: { id: true, displayName: true, username: true } },
        },
      });

      if (
        !target ||
        target.type !== "OWNER" ||
        target.status !== "ACTIVE" ||
        target.userId === actorUserId
      ) {
        throw new ApiMessageException("OWNERSHIP_TRANSFER_TARGET_INVALID", HttpStatus.CONFLICT);
      }

      const [{ now: requestedAt }] = await tx.$queryRaw<Array<{ now: Date }>>`
        SELECT clock_timestamp() AS "now"
      `;
      const scheduledAt = new Date(requestedAt.getTime() + 24 * 60 * 60 * 1000);

      const transfer = await tx.ownershipTransfer.create({
        data: {
          type: "VOLUNTARY",
          status: "PENDING",
          fromOwnerId: ownership.primaryOwner.id,
          toOwnerId: target.id,
          reason,
          requestedAt,
          scheduledAt,
          actorUserId,
        },
      });

      await tx.platformOwnership.update({
        where: { id: "platform" },
        data: {
          activeProcessType: "VOLUNTARY_TRANSFER",
          activeProcessId: transfer.id,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: "OWNERSHIP_TRANSFER_REQUESTED",
          entityType: "OwnershipTransfer",
          entityId: transfer.id,
          before: {
            primaryOwnerId: ownership.primaryOwner.id,
            activeProcessType: ownership.activeProcessType,
          },
          after: {
            transferId: transfer.id,
            targetOwnerId: target.id,
            targetUserId: target.userId,
            status: transfer.status,
            scheduledAt: scheduledAt.toISOString(),
          },
          metadata: { reason },
          ipAddress,
          userAgent,
        },
      });

      const owners = await tx.platformOwner.findMany({
        where: { removedAt: null },
        select: {
          user: { select: { email: true, displayName: true } },
        },
      });

      const recipients = owners.flatMap(({ user }) =>
        user.email?.trim()
          ? [{ email: user.email, name: user.displayName }]
          : [],
      );

      return {
        response: { ...transfer, target: target.user },
        recipients,
        scheduledAt,
      };
    });

    await this.notifyOwnershipMembers(result.recipients, {
      event: "TRANSFER_REQUESTED",
      targetName: result.response.target.displayName,
      scheduledAt: result.scheduledAt,
      reason,
    });

    return result.response;
  }

  async cancelOwnershipTransfer(
    actorUserId: string,
    input: CancelOwnershipTransferDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<unknown> {
    const reason = input.reason.trim();

    if (reason.length < 10) {
      throw new ApiMessageException("OWNERSHIP_REASON_TOO_SHORT", HttpStatus.CONFLICT);
    }

    await this.verifyPrimaryOwnerPassword(actorUserId, input.password, "CANCEL_OWNERSHIP_TRANSFER", ipAddress, userAgent);

    const result = await this.prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "PlatformOwnership"
        WHERE "id" = 'platform'
        FOR UPDATE
      `;

      if (lockedRows.length === 0) {
        throw new ApiMessageException("OWNERSHIP_NOT_INITIALIZED", HttpStatus.NOT_FOUND);
      }

      const ownership = await tx.platformOwnership.findUnique({
        where: { id: "platform" },
        select: {
          primaryOwner: {
            select: { id: true, userId: true, type: true, status: true },
          },
          activeProcessType: true,
          activeProcessId: true,
        },
      });

      if (
        !ownership ||
        ownership.primaryOwner.userId !== actorUserId ||
        ownership.primaryOwner.type !== "PRIMARY_OWNER" ||
        ownership.primaryOwner.status !== "ACTIVE"
      ) {
        throw new ApiMessageException("PRIMARY_OWNER_ACCESS_REQUIRED", HttpStatus.FORBIDDEN);
      }

      if (
        ownership.activeProcessType !== "VOLUNTARY_TRANSFER" ||
        !ownership.activeProcessId
      ) {
        throw new ApiMessageException("OWNERSHIP_TRANSFER_NOT_ACTIVE", HttpStatus.CONFLICT);
      }

      const transfer = await tx.ownershipTransfer.findUnique({
        where: { id: ownership.activeProcessId },
        select: {
          id: true,
          type: true,
          status: true,
          fromOwnerId: true,
          toOwnerId: true,
          scheduledAt: true,
          toOwner: { select: { user: { select: { displayName: true } } } },
        },
      });

      if (
        !transfer ||
        transfer.type !== "VOLUNTARY" ||
        transfer.status !== "PENDING" ||
        transfer.fromOwnerId !== ownership.primaryOwner.id
      ) {
        throw new ApiMessageException("OWNERSHIP_TRANSFER_NOT_CANCELLABLE", HttpStatus.CONFLICT);
      }

      const [{ now: cancelledAt }] = await tx.$queryRaw<Array<{ now: Date }>>`
        SELECT clock_timestamp() AS "now"
      `;

      const updateResult = await tx.ownershipTransfer.updateMany({
        where: {
          id: transfer.id,
          type: "VOLUNTARY",
          status: "PENDING",
          fromOwnerId: ownership.primaryOwner.id,
          toOwnerId: transfer.toOwnerId,
          scheduledAt: transfer.scheduledAt,
        },
        data: {
          status: "CANCELLED",
          cancelledAt,
          cancellationReason: reason,
        },
      });

      if (updateResult.count !== 1) {
        throw new ApiMessageException("OWNERSHIP_TRANSFER_NOT_PENDING", HttpStatus.CONFLICT);
      }

      await tx.platformOwnership.update({
        where: { id: "platform" },
        data: {
          activeProcessType: "NONE",
          activeProcessId: null,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: "OWNERSHIP_TRANSFER_CANCELLED",
          entityType: "OwnershipTransfer",
          entityId: transfer.id,
          before: {
            status: transfer.status,
            activeProcessType: ownership.activeProcessType,
            activeProcessId: ownership.activeProcessId,
          },
          after: {
            status: "CANCELLED",
            cancelledAt: cancelledAt.toISOString(),
            cancellationReason: reason,
          },
          metadata: { reason },
          ipAddress,
          userAgent,
        },
      });

      const owners = await tx.platformOwner.findMany({
        where: { removedAt: null },
        select: {
          user: { select: { email: true, displayName: true } },
        },
      });

      const recipients = owners.flatMap(({ user }) =>
        user.email?.trim()
          ? [{ email: user.email, name: user.displayName }]
          : [],
      );

      return {
        response: {
          id: transfer.id,
          status: "CANCELLED",
          cancelledAt,
        },
        recipients,
        targetName: transfer.toOwner.user.displayName,
        scheduledAt: transfer.scheduledAt,
      };
    });

    await this.notifyOwnershipMembers(result.recipients, {
      event: "TRANSFER_CANCELLED",
      targetName: result.targetName,
      scheduledAt: result.scheduledAt,
      reason,
    });

    return result.response;
  }

  private async notifyOwnershipMembers(
    recipients: Array<{ email: string; name: string }>,
    details: {
      event: "TRANSFER_REQUESTED" | "TRANSFER_CANCELLED" | "TRANSFER_COMPLETED" | "TRANSFER_AUTO_CANCELLED";
      targetName: string;
      scheduledAt: Date | null;
      reason?: string;
    },
  ): Promise<void> {
    const uniqueRecipients = Array.from(
      new Map(recipients.filter((recipient) => recipient.email.trim()).map((recipient) => [recipient.email.toLowerCase(), recipient])).values(),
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
        console.error("Ownership notification delivery failed:", result.reason);
      }
    });
  }
}
