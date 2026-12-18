-- CreateEnum
CREATE TYPE "PlatformOwnerType" AS ENUM ('PRIMARY_OWNER', 'OWNER', 'BACKUP_OWNER');

-- CreateEnum
CREATE TYPE "PlatformOwnerStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'REMOVED');

-- CreateEnum
CREATE TYPE "OwnershipHistoryAction" AS ENUM ('APPOINTED', 'PROMOTED', 'ROLE_CHANGED', 'SUSPENDED', 'RESTORED', 'REMOVED');

-- CreateEnum
CREATE TYPE "BackupOwnerHistoryAction" AS ENUM ('APPOINTED', 'REPLACED', 'UNASSIGNED');

-- CreateEnum
CREATE TYPE "OwnershipProcessType" AS ENUM ('NONE', 'VOLUNTARY_TRANSFER', 'EMERGENCY');

-- CreateEnum
CREATE TYPE "OwnershipTransferType" AS ENUM ('VOLUNTARY', 'EMERGENCY');

-- CreateEnum
CREATE TYPE "OwnershipTransferStatus" AS ENUM ('PENDING', 'COMPLETED', 'CANCELLED', 'REJECTED', 'FAILED');

-- CreateEnum
CREATE TYPE "OwnershipEmergencyStatus" AS ENUM ('PENDING_VERIFICATION', 'OBJECTION_WINDOW', 'ACTIVE', 'COMPLETED', 'CANCELLED', 'FAILED');

-- CreateEnum
CREATE TYPE "OwnershipEmergencyHistoryAction" AS ENUM ('REQUESTED', 'VERIFIED', 'OBJECTION_SUBMITTED', 'OBJECTION_FAILED', 'ACTIVATED', 'CANCELLED', 'COMPLETED', 'BACKUP_INELIGIBLE');

-- CreateEnum
CREATE TYPE "OwnershipRecoveryStatus" AS ENUM ('PENDING', 'COMPLETED', 'CANCELLED', 'FAILED');

-- CreateEnum
CREATE TYPE "OwnershipVerificationType" AS ENUM ('RECOVERY_CODE', 'AUTHENTICATOR', 'SECURITY_KEY', 'EMERGENCY_VERIFICATION', 'PRIMARY_OWNER_OBJECTION', 'PASSWORD_REAUTH');

-- CreateEnum
CREATE TYPE "OwnershipVerificationStatus" AS ENUM ('SUCCEEDED', 'FAILED', 'LOCKED');

-- CreateEnum
CREATE TYPE "OwnershipSecurityMethodType" AS ENUM ('AUTHENTICATOR', 'PHYSICAL_SECURITY_KEY', 'RECOVERY_CODES');

-- CreateEnum
CREATE TYPE "OwnershipSecurityMethodStatus" AS ENUM ('ACTIVE', 'DISABLED', 'REVOKED');

-- CreateEnum
CREATE TYPE "OwnershipSecurityMethodHistoryAction" AS ENUM ('ADDED', 'ACTIVATED', 'DISABLED', 'REVOKED', 'REPLACED');

-- CreateEnum
CREATE TYPE "OwnershipRecoveryCodeSetStatus" AS ENUM ('ACTIVE', 'REPLACED', 'REVOKED', 'EXHAUSTED');

-- CreateEnum
CREATE TYPE "OwnershipRecoveryCodeStatus" AS ENUM ('ACTIVE', 'USED', 'REVOKED');

-- CreateEnum
CREATE TYPE "SecurityOutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'PROCESSED', 'FAILED');

-- CreateEnum
CREATE TYPE "SecurityNotificationChannel" AS ENUM ('IN_APP', 'EMAIL', 'PUSH', 'SMS');

-- CreateEnum
CREATE TYPE "SecurityNotificationDeliveryStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- AlterTable
ALTER TABLE "AuditLog" ADD COLUMN     "correctsRecordId" TEXT;

-- CreateTable
CREATE TABLE "PlatformOwnership" (
    "id" TEXT NOT NULL DEFAULT 'platform',
    "primaryOwnerId" TEXT NOT NULL,
    "backupOwnerId" TEXT,
    "activeProcessType" "OwnershipProcessType" NOT NULL DEFAULT 'NONE',
    "activeProcessId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformOwnership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlatformOwner" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "PlatformOwnerType" NOT NULL,
    "status" "PlatformOwnerStatus" NOT NULL DEFAULT 'ACTIVE',
    "appointedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "suspendedAt" TIMESTAMP(3),
    "removedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformOwner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnershipHistory" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "action" "OwnershipHistoryAction" NOT NULL,
    "previousType" "PlatformOwnerType",
    "newType" "PlatformOwnerType",
    "reason" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OwnershipHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BackupOwnerHistory" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT,
    "action" "BackupOwnerHistoryAction" NOT NULL,
    "previousOwnerId" TEXT,
    "reason" TEXT NOT NULL,
    "actorUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BackupOwnerHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnershipTransfer" (
    "id" TEXT NOT NULL,
    "type" "OwnershipTransferType" NOT NULL,
    "status" "OwnershipTransferStatus" NOT NULL DEFAULT 'PENDING',
    "fromOwnerId" TEXT NOT NULL,
    "toOwnerId" TEXT NOT NULL,
    "emergencyId" TEXT,
    "reason" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "scheduledAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "actorUserId" TEXT NOT NULL,
    "cancellationReason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OwnershipTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnershipEmergency" (
    "id" TEXT NOT NULL,
    "primaryOwnerId" TEXT NOT NULL,
    "backupOwnerId" TEXT NOT NULL,
    "status" "OwnershipEmergencyStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "reason" TEXT NOT NULL,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedAt" TIMESTAMP(3),
    "objectionWindowEndsAt" TIMESTAMP(3),
    "activatedAt" TIMESTAMP(3),
    "automaticTransferAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "objectionFailedAttempts" INTEGER NOT NULL DEFAULT 0,
    "objectionLockedUntil" TIMESTAMP(3),
    "lastObjectionAttemptAt" TIMESTAMP(3),
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OwnershipEmergency_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnershipEmergencyHistory" (
    "id" TEXT NOT NULL,
    "emergencyId" TEXT NOT NULL,
    "action" "OwnershipEmergencyHistoryAction" NOT NULL,
    "actorUserId" TEXT,
    "reason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OwnershipEmergencyHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnershipRecovery" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "codeSetId" TEXT,
    "status" "OwnershipRecoveryStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT,
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "waitEndsAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OwnershipRecovery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnershipSecurityMethod" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" "OwnershipSecurityMethodType" NOT NULL,
    "status" "OwnershipSecurityMethodStatus" NOT NULL DEFAULT 'ACTIVE',
    "name" TEXT,
    "encryptedSecret" TEXT,
    "credentialId" TEXT,
    "publicKey" TEXT,
    "lastUsedAt" TIMESTAMP(3),
    "activatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "disabledAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OwnershipSecurityMethod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnershipSecurityMethodHistory" (
    "id" TEXT NOT NULL,
    "securityMethodId" TEXT NOT NULL,
    "action" "OwnershipSecurityMethodHistoryAction" NOT NULL,
    "actorUserId" TEXT,
    "reason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OwnershipSecurityMethodHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnershipRecoveryCodeSet" (
    "id" TEXT NOT NULL,
    "securityMethodId" TEXT NOT NULL,
    "status" "OwnershipRecoveryCodeSetStatus" NOT NULL DEFAULT 'ACTIVE',
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "replacedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "exhaustedAt" TIMESTAMP(3),
    "metadata" JSONB,

    CONSTRAINT "OwnershipRecoveryCodeSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnershipRecoveryCode" (
    "id" TEXT NOT NULL,
    "codeSetId" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "status" "OwnershipRecoveryCodeStatus" NOT NULL DEFAULT 'ACTIVE',
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OwnershipRecoveryCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OwnershipVerificationAttempt" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "recoveryId" TEXT,
    "emergencyId" TEXT,
    "securityMethodId" TEXT,
    "type" "OwnershipVerificationType" NOT NULL,
    "status" "OwnershipVerificationStatus" NOT NULL,
    "context" JSONB,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "attemptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OwnershipVerificationAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityOutboxEvent" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "SecurityOutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "nextAttemptAt" TIMESTAMP(3),
    "lockedAt" TIMESTAMP(3),
    "processedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SecurityOutboxEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityNotificationDelivery" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "channel" "SecurityNotificationChannel" NOT NULL,
    "status" "SecurityNotificationDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "nextAttemptAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SecurityNotificationDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PlatformOwnership_primaryOwnerId_key" ON "PlatformOwnership"("primaryOwnerId");

-- CreateIndex
CREATE UNIQUE INDEX "PlatformOwnership_backupOwnerId_key" ON "PlatformOwnership"("backupOwnerId");

-- CreateIndex
CREATE INDEX "PlatformOwnership_activeProcessType_activeProcessId_idx" ON "PlatformOwnership"("activeProcessType", "activeProcessId");

-- CreateIndex
CREATE INDEX "PlatformOwner_userId_status_idx" ON "PlatformOwner"("userId", "status");

-- CreateIndex
CREATE INDEX "PlatformOwner_type_status_idx" ON "PlatformOwner"("type", "status");

-- CreateIndex
CREATE INDEX "OwnershipHistory_ownerId_createdAt_idx" ON "OwnershipHistory"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "OwnershipHistory_actorUserId_createdAt_idx" ON "OwnershipHistory"("actorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "BackupOwnerHistory_createdAt_idx" ON "BackupOwnerHistory"("createdAt");

-- CreateIndex
CREATE INDEX "BackupOwnerHistory_actorUserId_createdAt_idx" ON "BackupOwnerHistory"("actorUserId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OwnershipTransfer_emergencyId_key" ON "OwnershipTransfer"("emergencyId");

-- CreateIndex
CREATE INDEX "OwnershipTransfer_status_type_idx" ON "OwnershipTransfer"("status", "type");

-- CreateIndex
CREATE INDEX "OwnershipTransfer_fromOwnerId_createdAt_idx" ON "OwnershipTransfer"("fromOwnerId", "createdAt");

-- CreateIndex
CREATE INDEX "OwnershipTransfer_toOwnerId_createdAt_idx" ON "OwnershipTransfer"("toOwnerId", "createdAt");

-- CreateIndex
CREATE INDEX "OwnershipTransfer_requestedAt_idx" ON "OwnershipTransfer"("requestedAt");

-- CreateIndex
CREATE INDEX "OwnershipEmergency_status_requestedAt_idx" ON "OwnershipEmergency"("status", "requestedAt");

-- CreateIndex
CREATE INDEX "OwnershipEmergency_backupOwnerId_status_idx" ON "OwnershipEmergency"("backupOwnerId", "status");

-- CreateIndex
CREATE INDEX "OwnershipEmergency_automaticTransferAt_idx" ON "OwnershipEmergency"("automaticTransferAt");

-- CreateIndex
CREATE INDEX "OwnershipEmergencyHistory_emergencyId_createdAt_idx" ON "OwnershipEmergencyHistory"("emergencyId", "createdAt");

-- CreateIndex
CREATE INDEX "OwnershipEmergencyHistory_actorUserId_createdAt_idx" ON "OwnershipEmergencyHistory"("actorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "OwnershipRecovery_userId_status_idx" ON "OwnershipRecovery"("userId", "status");

-- CreateIndex
CREATE INDEX "OwnershipRecovery_status_waitEndsAt_idx" ON "OwnershipRecovery"("status", "waitEndsAt");

-- CreateIndex
CREATE INDEX "OwnershipRecovery_lockedUntil_idx" ON "OwnershipRecovery"("lockedUntil");

-- CreateIndex
CREATE UNIQUE INDEX "OwnershipSecurityMethod_credentialId_key" ON "OwnershipSecurityMethod"("credentialId");

-- CreateIndex
CREATE INDEX "OwnershipSecurityMethod_userId_type_status_idx" ON "OwnershipSecurityMethod"("userId", "type", "status");

-- CreateIndex
CREATE INDEX "OwnershipSecurityMethodHistory_securityMethodId_createdAt_idx" ON "OwnershipSecurityMethodHistory"("securityMethodId", "createdAt");

-- CreateIndex
CREATE INDEX "OwnershipSecurityMethodHistory_actorUserId_createdAt_idx" ON "OwnershipSecurityMethodHistory"("actorUserId", "createdAt");

-- CreateIndex
CREATE INDEX "OwnershipRecoveryCodeSet_securityMethodId_status_idx" ON "OwnershipRecoveryCodeSet"("securityMethodId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "OwnershipRecoveryCode_codeHash_key" ON "OwnershipRecoveryCode"("codeHash");

-- CreateIndex
CREATE INDEX "OwnershipRecoveryCode_codeSetId_status_idx" ON "OwnershipRecoveryCode"("codeSetId", "status");

-- CreateIndex
CREATE INDEX "OwnershipVerificationAttempt_userId_attemptedAt_idx" ON "OwnershipVerificationAttempt"("userId", "attemptedAt");

-- CreateIndex
CREATE INDEX "OwnershipVerificationAttempt_recoveryId_attemptedAt_idx" ON "OwnershipVerificationAttempt"("recoveryId", "attemptedAt");

-- CreateIndex
CREATE INDEX "OwnershipVerificationAttempt_emergencyId_attemptedAt_idx" ON "OwnershipVerificationAttempt"("emergencyId", "attemptedAt");

-- CreateIndex
CREATE INDEX "OwnershipVerificationAttempt_type_status_attemptedAt_idx" ON "OwnershipVerificationAttempt"("type", "status", "attemptedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SecurityOutboxEvent_eventId_key" ON "SecurityOutboxEvent"("eventId");

-- CreateIndex
CREATE INDEX "SecurityOutboxEvent_status_nextAttemptAt_idx" ON "SecurityOutboxEvent"("status", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "SecurityOutboxEvent_eventType_createdAt_idx" ON "SecurityOutboxEvent"("eventType", "createdAt");

-- CreateIndex
CREATE INDEX "SecurityNotificationDelivery_userId_createdAt_idx" ON "SecurityNotificationDelivery"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "SecurityNotificationDelivery_status_nextAttemptAt_idx" ON "SecurityNotificationDelivery"("status", "nextAttemptAt");

-- CreateIndex
CREATE UNIQUE INDEX "SecurityNotificationDelivery_eventId_userId_channel_key" ON "SecurityNotificationDelivery"("eventId", "userId", "channel");

-- CreateIndex
CREATE INDEX "AuditLog_correctsRecordId_idx" ON "AuditLog"("correctsRecordId");

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_correctsRecordId_fkey" FOREIGN KEY ("correctsRecordId") REFERENCES "AuditLog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformOwnership" ADD CONSTRAINT "PlatformOwnership_primaryOwnerId_fkey" FOREIGN KEY ("primaryOwnerId") REFERENCES "PlatformOwner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformOwnership" ADD CONSTRAINT "PlatformOwnership_backupOwnerId_fkey" FOREIGN KEY ("backupOwnerId") REFERENCES "PlatformOwner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformOwner" ADD CONSTRAINT "PlatformOwner_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnershipHistory" ADD CONSTRAINT "OwnershipHistory_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "PlatformOwner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BackupOwnerHistory" ADD CONSTRAINT "BackupOwnerHistory_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "PlatformOwner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnershipTransfer" ADD CONSTRAINT "OwnershipTransfer_fromOwnerId_fkey" FOREIGN KEY ("fromOwnerId") REFERENCES "PlatformOwner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnershipTransfer" ADD CONSTRAINT "OwnershipTransfer_toOwnerId_fkey" FOREIGN KEY ("toOwnerId") REFERENCES "PlatformOwner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnershipTransfer" ADD CONSTRAINT "OwnershipTransfer_emergencyId_fkey" FOREIGN KEY ("emergencyId") REFERENCES "OwnershipEmergency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnershipEmergency" ADD CONSTRAINT "OwnershipEmergency_primaryOwnerId_fkey" FOREIGN KEY ("primaryOwnerId") REFERENCES "PlatformOwner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnershipEmergency" ADD CONSTRAINT "OwnershipEmergency_backupOwnerId_fkey" FOREIGN KEY ("backupOwnerId") REFERENCES "PlatformOwner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnershipEmergencyHistory" ADD CONSTRAINT "OwnershipEmergencyHistory_emergencyId_fkey" FOREIGN KEY ("emergencyId") REFERENCES "OwnershipEmergency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnershipRecovery" ADD CONSTRAINT "OwnershipRecovery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnershipRecovery" ADD CONSTRAINT "OwnershipRecovery_codeSetId_fkey" FOREIGN KEY ("codeSetId") REFERENCES "OwnershipRecoveryCodeSet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnershipSecurityMethod" ADD CONSTRAINT "OwnershipSecurityMethod_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnershipSecurityMethodHistory" ADD CONSTRAINT "OwnershipSecurityMethodHistory_securityMethodId_fkey" FOREIGN KEY ("securityMethodId") REFERENCES "OwnershipSecurityMethod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnershipRecoveryCodeSet" ADD CONSTRAINT "OwnershipRecoveryCodeSet_securityMethodId_fkey" FOREIGN KEY ("securityMethodId") REFERENCES "OwnershipSecurityMethod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnershipRecoveryCode" ADD CONSTRAINT "OwnershipRecoveryCode_codeSetId_fkey" FOREIGN KEY ("codeSetId") REFERENCES "OwnershipRecoveryCodeSet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnershipVerificationAttempt" ADD CONSTRAINT "OwnershipVerificationAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnershipVerificationAttempt" ADD CONSTRAINT "OwnershipVerificationAttempt_recoveryId_fkey" FOREIGN KEY ("recoveryId") REFERENCES "OwnershipRecovery"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnershipVerificationAttempt" ADD CONSTRAINT "OwnershipVerificationAttempt_emergencyId_fkey" FOREIGN KEY ("emergencyId") REFERENCES "OwnershipEmergency"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OwnershipVerificationAttempt" ADD CONSTRAINT "OwnershipVerificationAttempt_securityMethodId_fkey" FOREIGN KEY ("securityMethodId") REFERENCES "OwnershipSecurityMethod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SecurityNotificationDelivery" ADD CONSTRAINT "SecurityNotificationDelivery_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "SecurityOutboxEvent"("eventId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SecurityNotificationDelivery" ADD CONSTRAINT "SecurityNotificationDelivery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- ============================================================
-- Platform Ownership: Partial Unique Indexes
-- ============================================================

CREATE UNIQUE INDEX "PlatformOwner_one_active_membership_per_user"
ON "PlatformOwner" ("userId")
WHERE "status" = 'ACTIVE';

CREATE UNIQUE INDEX "PlatformOwner_one_active_primary_or_backup"
ON "PlatformOwner" ("type")
WHERE "status" = 'ACTIVE'
AND "type" IN ('PRIMARY_OWNER', 'BACKUP_OWNER');

CREATE UNIQUE INDEX "OwnershipTransfer_one_pending"
ON "OwnershipTransfer" ("status")
WHERE "status" = 'PENDING';

CREATE UNIQUE INDEX "OwnershipEmergency_one_non_terminal"
ON "OwnershipEmergency" ((1))
WHERE "status" IN ('PENDING_VERIFICATION', 'OBJECTION_WINDOW', 'ACTIVE');

CREATE UNIQUE INDEX "OwnershipRecoveryCodeSet_one_active_per_method"
ON "OwnershipRecoveryCodeSet" ("securityMethodId")
WHERE "status" = 'ACTIVE';

-- ============================================================
-- Platform Ownership: CHECK Constraints
-- ============================================================

ALTER TABLE "PlatformOwnership"
ADD CONSTRAINT "PlatformOwnership_singleton_id_check"
CHECK ("id" = 'platform');

ALTER TABLE "PlatformOwnership"
ADD CONSTRAINT "PlatformOwnership_distinct_owners_check"
CHECK ("backupOwnerId" IS NULL OR "backupOwnerId" <> "primaryOwnerId");

ALTER TABLE "PlatformOwnership"
ADD CONSTRAINT "PlatformOwnership_active_process_consistency_check"
CHECK (
    ("activeProcessType" = 'NONE' AND "activeProcessId" IS NULL)
    OR
    ("activeProcessType" <> 'NONE' AND "activeProcessId" IS NOT NULL)
);

ALTER TABLE "OwnershipRecovery"
ADD CONSTRAINT "OwnershipRecovery_failedAttempts_nonnegative"
CHECK ("failedAttempts" >= 0);

ALTER TABLE "OwnershipEmergency"
ADD CONSTRAINT "OwnershipEmergency_objectionAttempts_nonnegative"
CHECK ("objectionFailedAttempts" >= 0);

ALTER TABLE "OwnershipRecoveryCode"
ADD CONSTRAINT "OwnershipRecoveryCode_usedAt_consistency"
CHECK (
    ("status" = 'USED' AND "usedAt" IS NOT NULL)
    OR
    ("status" <> 'USED' AND "usedAt" IS NULL)
);

ALTER TABLE "SecurityOutboxEvent"
ADD CONSTRAINT "SecurityOutboxEvent_attempts_valid"
CHECK ("attempts" >= 0 AND "maxAttempts" > 0);

ALTER TABLE "SecurityNotificationDelivery"
ADD CONSTRAINT "SecurityNotificationDelivery_attempts_valid"
CHECK ("attempts" >= 0 AND "maxAttempts" > 0);
-- ============================================================
-- Append-only Security and Ownership History
-- ============================================================

CREATE OR REPLACE FUNCTION prevent_ownership_history_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION
        'This security and ownership history table is append-only. UPDATE and DELETE are forbidden.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "AuditLog_append_only"
BEFORE UPDATE OR DELETE ON "AuditLog"
FOR EACH ROW EXECUTE FUNCTION prevent_ownership_history_mutation();

CREATE TRIGGER "OwnershipHistory_append_only"
BEFORE UPDATE OR DELETE ON "OwnershipHistory"
FOR EACH ROW EXECUTE FUNCTION prevent_ownership_history_mutation();

CREATE TRIGGER "BackupOwnerHistory_append_only"
BEFORE UPDATE OR DELETE ON "BackupOwnerHistory"
FOR EACH ROW EXECUTE FUNCTION prevent_ownership_history_mutation();

CREATE TRIGGER "OwnershipEmergencyHistory_append_only"
BEFORE UPDATE OR DELETE ON "OwnershipEmergencyHistory"
FOR EACH ROW EXECUTE FUNCTION prevent_ownership_history_mutation();

CREATE TRIGGER "OwnershipSecurityMethodHistory_append_only"
BEFORE UPDATE OR DELETE ON "OwnershipSecurityMethodHistory"
FOR EACH ROW EXECUTE FUNCTION prevent_ownership_history_mutation();

CREATE TRIGGER "OwnershipVerificationAttempt_append_only"
BEFORE UPDATE OR DELETE ON "OwnershipVerificationAttempt"
FOR EACH ROW EXECUTE FUNCTION prevent_ownership_history_mutation();
-- ============================================================
-- Platform Ownership: Deferred Membership Consistency
-- ============================================================

CREATE OR REPLACE FUNCTION validate_platform_ownership_memberships()
RETURNS TRIGGER AS $$
DECLARE
    ownership_row RECORD;
BEGIN
    SELECT "primaryOwnerId", "backupOwnerId"
    INTO ownership_row
    FROM "PlatformOwnership"
    WHERE "id" = 'platform';

    IF NOT FOUND THEN
        RETURN NULL;
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM "PlatformOwner"
        WHERE "id" = ownership_row."primaryOwnerId"
          AND "type" = 'PRIMARY_OWNER'
          AND "status" = 'ACTIVE'
    ) THEN
        RAISE EXCEPTION
            'PlatformOwnership must reference an active PRIMARY_OWNER membership.';
    END IF;

    IF ownership_row."backupOwnerId" IS NOT NULL
       AND NOT EXISTS (
           SELECT 1
           FROM "PlatformOwner"
           WHERE "id" = ownership_row."backupOwnerId"
             AND "type" = 'BACKUP_OWNER'
             AND "status" = 'ACTIVE'
       ) THEN
        RAISE EXCEPTION
            'PlatformOwnership must reference an active BACKUP_OWNER membership.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM "PlatformOwner"
        WHERE "type" = 'BACKUP_OWNER'
          AND "status" = 'ACTIVE'
          AND "id" IS DISTINCT FROM ownership_row."backupOwnerId"
    ) THEN
        RAISE EXCEPTION
            'An active BACKUP_OWNER membership must match PlatformOwnership.backupOwnerId.';
    END IF;

    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "PlatformOwnership_membership_consistency"
AFTER INSERT OR UPDATE ON "PlatformOwnership"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION validate_platform_ownership_memberships();

CREATE CONSTRAINT TRIGGER "PlatformOwner_membership_consistency"
AFTER INSERT OR UPDATE OR DELETE ON "PlatformOwner"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION validate_platform_ownership_memberships();
CREATE OR REPLACE FUNCTION prevent_platform_ownership_delete()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'The PlatformOwnership singleton row cannot be deleted.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "PlatformOwnership_no_delete"
BEFORE DELETE ON "PlatformOwnership"
FOR EACH ROW
EXECUTE FUNCTION prevent_platform_ownership_delete();
-- ============================================================
-- Recovery Codes: Exact Set Size and Immutable Identity
-- ============================================================

CREATE OR REPLACE FUNCTION protect_recovery_code_identity()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Recovery codes cannot be deleted.';
    END IF;

    IF NEW."codeSetId" <> OLD."codeSetId"
       OR NEW."codeHash" <> OLD."codeHash"
       OR NEW."createdAt" <> OLD."createdAt" THEN
        RAISE EXCEPTION 'Recovery code identity is immutable.';
    END IF;

    IF OLD."status" = 'USED' AND NEW."status" <> 'USED' THEN
        RAISE EXCEPTION 'A used recovery code cannot be reactivated or revoked.';
    END IF;

    IF OLD."status" = 'REVOKED' AND NEW."status" <> 'REVOKED' THEN
        RAISE EXCEPTION 'A revoked recovery code cannot be reactivated.';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "OwnershipRecoveryCode_identity_protection"
BEFORE UPDATE OR DELETE ON "OwnershipRecoveryCode"
FOR EACH ROW
EXECUTE FUNCTION protect_recovery_code_identity();
-- ============================================================
-- Recovery Codes: Validate Set Size on Parent and Child Changes
-- ============================================================

CREATE OR REPLACE FUNCTION validate_recovery_code_set_size()
RETURNS TRIGGER AS $$
DECLARE
    old_set_id TEXT;
    new_set_id TEXT;
    code_count INTEGER;
BEGIN
    IF TG_TABLE_NAME = 'OwnershipRecoveryCodeSet' THEN
        IF TG_OP <> 'INSERT' THEN
            old_set_id := OLD."id";
        END IF;
        IF TG_OP <> 'DELETE' THEN
            new_set_id := NEW."id";
        END IF;
    ELSE
        IF TG_OP <> 'INSERT' THEN
            old_set_id := OLD."codeSetId";
        END IF;
        IF TG_OP <> 'DELETE' THEN
            new_set_id := NEW."codeSetId";
        END IF;
    END IF;

    IF old_set_id IS NOT NULL THEN
        SELECT COUNT(*) INTO code_count
        FROM "OwnershipRecoveryCode"
        WHERE "codeSetId" = old_set_id;

        IF code_count <> 10 THEN
            RAISE EXCEPTION
                'Recovery code set % must contain exactly 10 codes. Found: %',
                old_set_id, code_count;
        END IF;
    END IF;

    IF new_set_id IS NOT NULL
       AND new_set_id IS DISTINCT FROM old_set_id THEN
        SELECT COUNT(*) INTO code_count
        FROM "OwnershipRecoveryCode"
        WHERE "codeSetId" = new_set_id;

        IF code_count <> 10 THEN
            RAISE EXCEPTION
                'Recovery code set % must contain exactly 10 codes. Found: %',
                new_set_id, code_count;
        END IF;
    ELSIF new_set_id IS NOT NULL AND old_set_id IS NULL THEN
        SELECT COUNT(*) INTO code_count
        FROM "OwnershipRecoveryCode"
        WHERE "codeSetId" = new_set_id;

        IF code_count <> 10 THEN
            RAISE EXCEPTION
                'Recovery code set % must contain exactly 10 codes. Found: %',
                new_set_id, code_count;
        END IF;
    END IF;

    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER "OwnershipRecoveryCodeSet_exactly_ten"
AFTER INSERT OR UPDATE ON "OwnershipRecoveryCodeSet"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION validate_recovery_code_set_size();

CREATE CONSTRAINT TRIGGER "OwnershipRecoveryCode_exactly_ten"
AFTER INSERT OR UPDATE OR DELETE ON "OwnershipRecoveryCode"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION validate_recovery_code_set_size();

CREATE OR REPLACE FUNCTION prevent_recovery_code_set_delete()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Recovery code sets cannot be deleted.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "OwnershipRecoveryCodeSet_no_delete"
BEFORE DELETE ON "OwnershipRecoveryCodeSet"
FOR EACH ROW
EXECUTE FUNCTION prevent_recovery_code_set_delete();
-- ============================================================
-- Platform Ownership: Active Process Consistency
-- ============================================================

CREATE OR REPLACE FUNCTION validate_platform_active_process()
RETURNS TRIGGER AS $$
DECLARE
    ownership_row RECORD;
    ownership_exists BOOLEAN;
    pending_voluntary_count INTEGER;
    active_emergency_count INTEGER;
BEGIN
    SELECT
        "activeProcessType",
        "activeProcessId"
    INTO ownership_row
    FROM "PlatformOwnership"
    WHERE "id" = 'platform';

    ownership_exists := FOUND;

    SELECT COUNT(*)
    INTO pending_voluntary_count
    FROM "OwnershipTransfer"
    WHERE "type" = 'VOLUNTARY'
      AND "status" = 'PENDING';

    SELECT COUNT(*)
    INTO active_emergency_count
    FROM "OwnershipEmergency"
    WHERE "status" IN (
        'PENDING_VERIFICATION',
        'OBJECTION_WINDOW',
        'ACTIVE'
    );

    IF NOT ownership_exists THEN
        IF pending_voluntary_count > 0
           OR active_emergency_count > 0 THEN
            RAISE EXCEPTION
                'Active ownership processes require the PlatformOwnership singleton.';
        END IF;

        RETURN NULL;
    END IF;

    IF pending_voluntary_count > 1 OR active_emergency_count > 1 THEN
        RAISE EXCEPTION
            'Only one process of each ownership type may be active.';
    END IF;

    IF pending_voluntary_count = 1
       AND active_emergency_count = 1 THEN
        RAISE EXCEPTION
            'Voluntary transfer and emergency cannot be active simultaneously.';
    END IF;

    IF pending_voluntary_count = 1 THEN
        IF ownership_row."activeProcessType" IS DISTINCT FROM 'VOLUNTARY_TRANSFER'
           OR NOT EXISTS (
               SELECT 1
               FROM "OwnershipTransfer"
               WHERE "id" = ownership_row."activeProcessId"
                 AND "type" = 'VOLUNTARY'
                 AND "status" = 'PENDING'
           ) THEN
            RAISE EXCEPTION
                'A pending voluntary transfer must match the active ownership lock.';
        END IF;
    END IF;

    IF active_emergency_count = 1 THEN
        IF ownership_row."activeProcessType" IS DISTINCT FROM 'EMERGENCY'
           OR NOT EXISTS (
               SELECT 1
               FROM "OwnershipEmergency"
               WHERE "id" = ownership_row."activeProcessId"
                 AND "status" IN (
                     'PENDING_VERIFICATION',
                     'OBJECTION_WINDOW',
                     'ACTIVE'
                 )
           ) THEN
            RAISE EXCEPTION
                'An active emergency must match the active ownership lock.';
        END IF;
    END IF;

    IF pending_voluntary_count = 0
       AND active_emergency_count = 0
       AND (
           ownership_row."activeProcessType" IS DISTINCT FROM 'NONE'
           OR ownership_row."activeProcessId" IS NOT NULL
       ) THEN
        RAISE EXCEPTION
            'The ownership process lock must be cleared when no process is active.';
    END IF;

    RETURN NULL;
END;
$$ LANGUAGE plpgsql;
CREATE CONSTRAINT TRIGGER "PlatformOwnership_active_process_consistency"
AFTER INSERT OR UPDATE ON "PlatformOwnership"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION validate_platform_active_process();

CREATE CONSTRAINT TRIGGER "OwnershipTransfer_active_process_consistency"
AFTER INSERT OR UPDATE OR DELETE ON "OwnershipTransfer"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION validate_platform_active_process();

CREATE CONSTRAINT TRIGGER "OwnershipEmergency_active_process_consistency"
AFTER INSERT OR UPDATE OR DELETE ON "OwnershipEmergency"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION validate_platform_active_process();
-- ============================================================
-- Ownership Transfer: Timestamp and Status Consistency
-- ============================================================

ALTER TABLE "OwnershipTransfer"
ADD CONSTRAINT "OwnershipTransfer_scheduled_after_requested"
CHECK (
    "scheduledAt" IS NULL
    OR "scheduledAt" > "requestedAt"
);

ALTER TABLE "OwnershipTransfer"
ADD CONSTRAINT "OwnershipTransfer_completed_status_consistency"
CHECK (
    ("status" = 'COMPLETED' AND "completedAt" IS NOT NULL)
    OR
    ("status" <> 'COMPLETED' AND "completedAt" IS NULL)
);

ALTER TABLE "OwnershipTransfer"
ADD CONSTRAINT "OwnershipTransfer_cancelled_status_consistency"
CHECK (
    ("status" = 'CANCELLED' AND "cancelledAt" IS NOT NULL)
    OR
    ("status" <> 'CANCELLED' AND "cancelledAt" IS NULL)
);

ALTER TABLE "OwnershipTransfer"
ADD CONSTRAINT "OwnershipTransfer_terminal_timestamps_exclusive"
CHECK (
    NOT (
        "completedAt" IS NOT NULL
        AND "cancelledAt" IS NOT NULL
    )
);

ALTER TABLE "OwnershipTransfer"
ADD CONSTRAINT "OwnershipTransfer_emergency_link_consistency"
CHECK (
    ("type" = 'VOLUNTARY' AND "emergencyId" IS NULL)
    OR
    ("type" = 'EMERGENCY' AND "emergencyId" IS NOT NULL)
);

-- ============================================================
-- Ownership Emergency: Timestamp and Status Consistency
-- ============================================================


ALTER TABLE "OwnershipEmergency"
ADD CONSTRAINT "OwnershipEmergency_objection_window_consistency"
CHECK (
    "objectionWindowEndsAt" IS NULL
    OR (
        "verifiedAt" IS NOT NULL
        AND "objectionWindowEndsAt" > "verifiedAt"
    )
);


ALTER TABLE "OwnershipEmergency"
ADD CONSTRAINT "OwnershipEmergency_automatic_transfer_consistency"
CHECK (
    "automaticTransferAt" IS NULL
    OR (
        "activatedAt" IS NOT NULL
        AND "automaticTransferAt" = "activatedAt" + INTERVAL '48 hours'
    )
);

ALTER TABLE "OwnershipEmergency"
ADD CONSTRAINT "OwnershipEmergency_completed_status_consistency"
CHECK (
    ("status" = 'COMPLETED' AND "completedAt" IS NOT NULL)
    OR
    ("status" <> 'COMPLETED' AND "completedAt" IS NULL)
);

ALTER TABLE "OwnershipEmergency"
ADD CONSTRAINT "OwnershipEmergency_cancelled_status_consistency"
CHECK (
    ("status" = 'CANCELLED' AND "cancelledAt" IS NOT NULL)
    OR
    ("status" <> 'CANCELLED' AND "cancelledAt" IS NULL)
);

ALTER TABLE "OwnershipEmergency"
ADD CONSTRAINT "OwnershipEmergency_terminal_timestamps_exclusive"
CHECK (
    NOT (
        "completedAt" IS NOT NULL
        AND "cancelledAt" IS NOT NULL
    )
);

ALTER TABLE "OwnershipEmergency"
ADD CONSTRAINT "OwnershipEmergency_objection_attempts_nonnegative"
CHECK (
    "objectionFailedAttempts" >= 0
);
-- ============================================================
-- Final Fix: Emergency Verification and Activation Consistency
-- ============================================================


ALTER TABLE "OwnershipEmergency"
ADD CONSTRAINT "OwnershipEmergency_verified_timestamp_consistency"
CHECK (
    (
        "status" = 'PENDING_VERIFICATION'
        AND "verifiedAt" IS NULL
    )
    OR
    (
        "status" IN ('OBJECTION_WINDOW', 'ACTIVE', 'COMPLETED')
        AND "verifiedAt" IS NOT NULL
    )
    OR
    "status" IN ('CANCELLED', 'FAILED')
);


ALTER TABLE "OwnershipEmergency"
ADD CONSTRAINT "OwnershipEmergency_activation_consistency"
CHECK (
    (
        "status" IN ('PENDING_VERIFICATION', 'OBJECTION_WINDOW')
        AND "activatedAt" IS NULL
    )
    OR
    (
        "status" IN ('ACTIVE', 'COMPLETED')
        AND "activatedAt" IS NOT NULL
    )
    OR
    "status" IN ('CANCELLED', 'FAILED')
);

-- ============================================================
-- Final Recovery, Recovery Code Set and Notification Constraints
-- ============================================================

CREATE UNIQUE INDEX "OwnershipRecovery_one_pending_per_user"
ON "OwnershipRecovery" ("userId")
WHERE "status" = 'PENDING';

ALTER TABLE "OwnershipRecovery"
ADD CONSTRAINT "OwnershipRecovery_terminal_timestamp_consistency"
CHECK (
    (
        "status" = 'COMPLETED'
        AND "completedAt" IS NOT NULL
        AND "cancelledAt" IS NULL
    )
    OR
    (
        "status" = 'CANCELLED'
        AND "cancelledAt" IS NOT NULL
        AND "completedAt" IS NULL
    )
    OR
    (
        "status" IN ('PENDING', 'FAILED')
        AND "completedAt" IS NULL
        AND "cancelledAt" IS NULL
    )
);

ALTER TABLE "OwnershipRecoveryCodeSet"
ADD CONSTRAINT "OwnershipRecoveryCodeSet_status_timestamp_consistency"
CHECK (
    (
        "status" = 'ACTIVE'
        AND "replacedAt" IS NULL
        AND "revokedAt" IS NULL
        AND "exhaustedAt" IS NULL
    )
    OR
    ("status" = 'REPLACED' AND "replacedAt" IS NOT NULL)
    OR
    ("status" = 'REVOKED' AND "revokedAt" IS NOT NULL)
    OR
    ("status" = 'EXHAUSTED' AND "exhaustedAt" IS NOT NULL)
);

ALTER TABLE "SecurityNotificationDelivery"
ADD CONSTRAINT "SecurityNotificationDelivery_sent_timestamp_consistency"
CHECK (
    ("status" = 'SENT' AND "sentAt" IS NOT NULL)
    OR
    ("status" <> 'SENT' AND "sentAt" IS NULL)
);

-- FINAL OWNERSHIP TIMELINE AND SECURITY LIMITS
-- ============================================================

-- Remove the logically duplicated nonnegative-attempt constraint.
ALTER TABLE "OwnershipEmergency"
DROP CONSTRAINT "OwnershipEmergency_objection_attempts_nonnegative";

-- Voluntary ownership transfer must wait exactly 24 hours.
ALTER TABLE "OwnershipTransfer"
ADD CONSTRAINT "OwnershipTransfer_voluntary_24h_wait"
CHECK (
    (
        "type" = 'VOLUNTARY'
        AND "scheduledAt" IS NOT NULL
        AND "scheduledAt" = "requestedAt" + INTERVAL '24 hours'
        AND (
            "status" <> 'COMPLETED'
            OR "completedAt" >= "scheduledAt"
        )
    )
    OR
    (
        "type" = 'EMERGENCY'
        AND (
            "scheduledAt" IS NULL
            OR "scheduledAt" > "requestedAt"
        )
    )
);

-- Emergency state must have the timestamps required by its phase.
-- CANCELLED and FAILED retain timestamps from earlier phases.
ALTER TABLE "OwnershipEmergency"
ADD CONSTRAINT "OwnershipEmergency_phase_timestamp_matrix"
CHECK (
    (
        "status" = 'PENDING_VERIFICATION'
        AND "verifiedAt" IS NULL
        AND "objectionWindowEndsAt" IS NULL
        AND "activatedAt" IS NULL
        AND "automaticTransferAt" IS NULL
        AND "completedAt" IS NULL
        AND "cancelledAt" IS NULL
    )
    OR
    (
        "status" = 'OBJECTION_WINDOW'
        AND "verifiedAt" IS NOT NULL
        AND "objectionWindowEndsAt" IS NOT NULL
        AND "activatedAt" IS NULL
        AND "automaticTransferAt" IS NULL
        AND "completedAt" IS NULL
        AND "cancelledAt" IS NULL
    )
    OR
    (
        "status" = 'ACTIVE'
        AND "verifiedAt" IS NOT NULL
        AND "objectionWindowEndsAt" IS NOT NULL
        AND "activatedAt" IS NOT NULL
        AND "automaticTransferAt" IS NOT NULL
        AND "completedAt" IS NULL
        AND "cancelledAt" IS NULL
    )
    OR
    (
        "status" = 'COMPLETED'
        AND "verifiedAt" IS NOT NULL
        AND "objectionWindowEndsAt" IS NOT NULL
        AND "activatedAt" IS NOT NULL
        AND "automaticTransferAt" IS NOT NULL
        AND "completedAt" IS NOT NULL
        AND "cancelledAt" IS NULL
        AND "completedAt" >= "activatedAt"
    )
    OR
    (
        "status" = 'CANCELLED'
        AND "cancelledAt" IS NOT NULL
        AND "completedAt" IS NULL
        AND (
            (
                "verifiedAt" IS NULL
                AND "objectionWindowEndsAt" IS NULL
                AND "activatedAt" IS NULL
                AND "automaticTransferAt" IS NULL
            )
            OR
            (
                "verifiedAt" IS NOT NULL
                AND "objectionWindowEndsAt" IS NOT NULL
                AND "activatedAt" IS NULL
                AND "automaticTransferAt" IS NULL
            )
            OR
            (
                "verifiedAt" IS NOT NULL
                AND "objectionWindowEndsAt" IS NOT NULL
                AND "activatedAt" IS NOT NULL
                AND "automaticTransferAt" IS NOT NULL
            )
        )
    )
    OR
    (
        "status" = 'FAILED'
        AND "completedAt" IS NULL
        AND "cancelledAt" IS NULL
        AND (
            (
                "verifiedAt" IS NULL
                AND "objectionWindowEndsAt" IS NULL
                AND "activatedAt" IS NULL
                AND "automaticTransferAt" IS NULL
            )
            OR
            (
                "verifiedAt" IS NOT NULL
                AND "objectionWindowEndsAt" IS NOT NULL
                AND "activatedAt" IS NULL
                AND "automaticTransferAt" IS NULL
            )
            OR
            (
                "verifiedAt" IS NOT NULL
                AND "objectionWindowEndsAt" IS NOT NULL
                AND "activatedAt" IS NOT NULL
                AND "automaticTransferAt" IS NOT NULL
            )
        )
    )
);

-- Verification opens a six-hour objection window.
ALTER TABLE "OwnershipEmergency"
ADD CONSTRAINT "OwnershipEmergency_objection_exactly_6h"
CHECK (
    "objectionWindowEndsAt" IS NULL
    OR "objectionWindowEndsAt" = "verifiedAt" + INTERVAL '6 hours'
);

-- Activation cannot precede the end of the objection window.
ALTER TABLE "OwnershipEmergency"
ADD CONSTRAINT "OwnershipEmergency_activation_after_objection"
CHECK (
    "activatedAt" IS NULL
    OR (
        "objectionWindowEndsAt" IS NOT NULL
        AND "activatedAt" >= "objectionWindowEndsAt"
    )
);

-- Objection attempts: three failures trigger a 30-minute lock.
ALTER TABLE "OwnershipEmergency"
ADD CONSTRAINT "OwnershipEmergency_objection_lock_consistency"
CHECK (
    "objectionFailedAttempts" BETWEEN 0 AND 3
    AND (
        ("objectionFailedAttempts" = 3
         AND "objectionLockedUntil" IS NOT NULL
         AND "lastObjectionAttemptAt" IS NOT NULL
         AND "objectionLockedUntil" = "lastObjectionAttemptAt" + INTERVAL '30 minutes')
        OR
        ("objectionFailedAttempts" < 3
         AND "objectionLockedUntil" IS NULL)
    )
);

-- Recovery has a fixed 24-hour waiting period.
ALTER TABLE "OwnershipRecovery"
ADD CONSTRAINT "OwnershipRecovery_wait_24h_consistency"
CHECK (
    (
        "waitEndsAt" IS NULL
        AND "status" IN ('CANCELLED', 'FAILED')
    )
    OR
    (
        "waitEndsAt" IS NOT NULL
        AND "waitEndsAt" = "requestedAt" + INTERVAL '24 hours'
        AND (
            "status" <> 'COMPLETED'
            OR "completedAt" >= "waitEndsAt"
        )
    )
);

-- Five failed recovery attempts trigger a 24-hour lock.
ALTER TABLE "OwnershipRecovery"
ADD CONSTRAINT "OwnershipRecovery_attempt_lock_consistency"
CHECK (
    "failedAttempts" BETWEEN 0 AND 5
    AND (
        ("failedAttempts" = 5 AND "lockedUntil" IS NOT NULL)
        OR
        ("failedAttempts" < 5 AND "lockedUntil" IS NULL)
    )
);

-- Notification delivery attempts cannot exceed the configured limit.
ALTER TABLE "SecurityNotificationDelivery"
ADD CONSTRAINT "SecurityNotificationDelivery_attempts_within_limit"
CHECK ("attempts" <= "maxAttempts");
