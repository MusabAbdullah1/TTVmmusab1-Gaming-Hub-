
import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
} from "@nestjs/common";

import { randomUUID } from "node:crypto";

import { Prisma, ProcessedCommand } from "@hub/database";

import { PrismaService } from "../../database/prisma.service";
import {
  ProcessedCommandExecutionResult,
  ProcessedCommandRequest,
  ProcessedCommandStatus,
} from "./contracts";

@Injectable()
export class ProcessedCommandService {
  private static readonly CLAIM_LEASE_MS = 30_000;

  constructor(private readonly prisma: PrismaService) {}

  async findExisting(
    request: ProcessedCommandRequest,
  ): Promise<ProcessedCommand | null> {
    const existing = await this.prisma.processedCommand.findUnique({
      where: { commandId: request.commandId },
    });

    if (!existing) {
      return null;
    }

    this.validateExisting(existing, request);

    return existing;
  }

  async execute<TResult extends Prisma.InputJsonValue>(
    request: ProcessedCommandRequest,
    operation: (
      tx: Prisma.TransactionClient,
    ) => Promise<TResult>,
  ): Promise<ProcessedCommandExecutionResult<TResult>> {
    const claimToken = randomUUID();

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.processedCommand.create({
          data: {
            commandId: request.commandId,
            commandType: request.commandType,
            matchId: request.matchId ?? null,
            payloadHash: request.payloadHash,
            status: ProcessedCommandStatus.PROCESSING,
            claimToken,
            lockExpiresAt: null,
          },
        });

        const leaseUpdated = await tx.$executeRaw`
          UPDATE "ProcessedCommand"
          SET "lockExpiresAt" =
            clock_timestamp() +
            (${ProcessedCommandService.CLAIM_LEASE_MS} * INTERVAL '1 millisecond')
          WHERE "commandId" = ${request.commandId}
            AND "status" = 'PROCESSING'
            AND "claimToken" = ${claimToken}
        `;

        if (leaseUpdated !== 1) {
          throw new ConflictException(
            "Command reservation lease could not be established.",
          );
        }
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        const existing = await this.findExisting(request);

        if (!existing) {
          throw new ConflictException(
            "Command reservation could not be confirmed.",
          );
        }

        const terminalResult = this.getTerminalResult<TResult>(
          request.commandId,
          existing,
        );

        if (terminalResult) {
          return terminalResult;
        }

        const reclaimed = await this.prisma.$executeRaw`
          UPDATE "ProcessedCommand"
          SET
            "claimToken" = ${claimToken},
            "lockExpiresAt" =
              clock_timestamp() +
              (${ProcessedCommandService.CLAIM_LEASE_MS} * INTERVAL '1 millisecond')
          WHERE "commandId" = ${request.commandId}
            AND "status" = 'PROCESSING'
            AND (
              "lockExpiresAt" IS NULL
              OR "lockExpiresAt" <= clock_timestamp()
            )
        `;

        if (reclaimed !== 1) {
          const latest = await this.findExisting(request);

          if (!latest) {
            throw new ConflictException(
              "Command reservation no longer exists.",
            );
          }

          const latestTerminalResult = this.getTerminalResult<TResult>(
            request.commandId,
            latest,
          );

          if (latestTerminalResult) {
            return latestTerminalResult;
          }

          throw new ConflictException(
            "This command is currently being processed.",
          );
        }
      } else {
        let reservation: ProcessedCommand | null;

        try {
          reservation = await this.prisma.processedCommand.findUnique({
            where: { commandId: request.commandId },
          });
        } catch {
          throw error;
        }

        if (
          !reservation ||
          reservation.status !== ProcessedCommandStatus.PROCESSING ||
          reservation.claimToken !== claimToken
        ) {
          throw error;
        }
      }
    }

    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const lockedRows = await tx.$queryRaw<
          Array<{ commandId: string }>
        >`
          SELECT "commandId"
          FROM "ProcessedCommand"
          WHERE "commandId" = ${request.commandId}
          FOR UPDATE
        `;

        if (lockedRows.length !== 1) {
          throw new ConflictException(
            "Command reservation no longer exists.",
          );
        }

        const current = await tx.processedCommand.findUnique({
          where: { commandId: request.commandId },
        });

        if (
          !current ||
          current.status !== ProcessedCommandStatus.PROCESSING ||
          current.claimToken !== claimToken
        ) {
          throw new ConflictException(
            "Command processing ownership has been lost.",
          );
        }

        const executionResult = await operation(tx);

        const completed = await tx.processedCommand.updateMany({
          where: {
            commandId: request.commandId,
            status: ProcessedCommandStatus.PROCESSING,
            claimToken,
          },
          data: {
            status: ProcessedCommandStatus.COMPLETED,
            result: executionResult,
            errorCode: null,
            errorMessage: null,
            completedAt: new Date(),
            lockExpiresAt: null,
            claimToken: null,
          },
        });

        if (completed.count !== 1) {
          throw new ConflictException(
            "Command processing ownership was lost before completion.",
          );
        }

        return executionResult;
      });

      return {
        commandId: request.commandId,
        status: ProcessedCommandStatus.COMPLETED,
        duplicate: false,
        result,
      };
    } catch (error) {
      let failureUpdate: { count: number };

      try {
        failureUpdate = await this.prisma.processedCommand.updateMany({
          where: {
            commandId: request.commandId,
            status: ProcessedCommandStatus.PROCESSING,
            claimToken,
          },
          data: {
            status: ProcessedCommandStatus.FAILED,
            errorCode: "EXECUTION_FAILED",
            errorMessage:
              error instanceof Error
                ? error.message
                : "Unknown execution error",
            completedAt: new Date(),
            lockExpiresAt: null,
            claimToken: null,
          },
        });
      } catch {
        throw new InternalServerErrorException(
          "Command execution outcome could not be persisted.",
        );
      }

      if (failureUpdate.count === 1) {
        throw error;
      }

      let latest: ProcessedCommand | null;

      try {
        latest = await this.findExisting(request);
      } catch {
        throw new InternalServerErrorException(
          "Command execution outcome could not be verified.",
        );
      }

      if (latest) {
        const terminalResult = this.getTerminalResult<TResult>(
          request.commandId,
          latest,
        );

        if (terminalResult) {
          return terminalResult;
        }
      }

      throw new ConflictException(
        "Command processing ownership was lost. Retry using the same command ID.",
      );
    }
  }

  private getTerminalResult<TResult>(
    commandId: string,
    existing: ProcessedCommand,
  ): ProcessedCommandExecutionResult<TResult> | null {
    if (existing.status === ProcessedCommandStatus.COMPLETED) {
      return {
        commandId,
        status: ProcessedCommandStatus.COMPLETED,
        duplicate: true,
        result: existing.result as TResult,
      };
    }

    if (existing.status === ProcessedCommandStatus.FAILED) {
      return {
        commandId,
        status: ProcessedCommandStatus.FAILED,
        duplicate: true,
        errorCode: existing.errorCode ?? "PREVIOUSLY_FAILED",
      };
    }

    return null;
  }

  private validateExisting(
    existing: ProcessedCommand,
    request: ProcessedCommandRequest,
  ): void {
    if (
      existing.payloadHash !== request.payloadHash ||
      existing.commandType !== request.commandType ||
      existing.matchId !== (request.matchId ?? null)
    ) {
      throw new ConflictException(
        "Command ID was already used with a different request.",
      );
    }
  }
}
