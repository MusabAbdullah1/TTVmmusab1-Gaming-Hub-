import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import { Prisma } from "@hub/database";
import { randomUUID } from "node:crypto";

import { PlayerIdentity } from "../../platform/players/player-identity.service";

import { EngineCommandService } from "./engine-command.service";
import { OutboxService } from "./outbox.service";
import { MatchTimerLifecycleService } from "./match-timer-lifecycle.service";
import { MatchEventType } from "./events/event.types";

import {
  EngineCommand,
  EngineCommandContext,
  EngineCommandType,
  MatchStatus,
  ParticipantStatus,
} from "./contracts";

interface AbandonMatchPayload {
  readonly matchId: string;
  readonly reason: string;
  readonly source: "HOST" | "SYSTEM";
}

type AbandonmentSource = "HOST" | "SYSTEM";

type MatchForAbandonment = Prisma.GameMatchGetPayload<{
  include: {
    participants: true;
  };
}>;

@Injectable()
export class AbandonMatchService {
  constructor(
    private readonly commandService: EngineCommandService,
    private readonly outboxService: OutboxService,
    private readonly timerLifecycle: MatchTimerLifecycleService,
  ) {}

  async abandon(
    identity: PlayerIdentity,
    matchId: string,
    commandId: string,
    reason = "ABANDONED_BY_HOST",
  ) {
    return this.executeAbandonment(
      identity,
      matchId,
      commandId,
      reason,
      "HOST",
    );
  }

  async abandonBySystem(
    matchId: string,
    commandId: string,
    reason: string,
  ) {
    return this.executeAbandonment(
      null,
      matchId,
      commandId,
      reason,
      "SYSTEM",
    );
  }

  async abandonInTransaction(
    tx: Prisma.TransactionClient,
    match: MatchForAbandonment,
    reason: string,
    source: AbandonmentSource,
    abandonedAt = new Date(),
  ) {
    if (!reason?.trim() || reason.trim().length > 200) {
      throw new BadRequestException(
        "Abandonment reason must contain between 1 and 200 characters.",
      );
    }

    if (
      match.status !== MatchStatus.CREATED &&
      match.status !== MatchStatus.IN_PROGRESS
    ) {
      throw new ConflictException(
        "Only CREATED or IN_PROGRESS matches can be abandoned.",
      );
    }

    if (
      source === "SYSTEM" &&
      match.status !== MatchStatus.IN_PROGRESS
    ) {
      throw new ConflictException(
        "System abandonment requires an IN_PROGRESS match.",
      );
    }

    const normalizedReason = reason.trim();

    await this.timerLifecycle.cancelActiveTimers(
      tx,
      match.id,
      abandonedAt,
      "MATCH_ABANDONED",
    );

    const update = await tx.gameMatch.updateMany({
      where: {
        id: match.id,
        status: match.status,
        aggregateVersion: match.aggregateVersion,
      },
      data: {
        status: MatchStatus.ABANDONED,
        endedAt: abandonedAt,
        resultSummary: {
          source,
          abandonment: {
            source,
            reason: normalizedReason,
            abandonedAt: abandonedAt.toISOString(),
          },
          participantCount: match.participants.length,
        } as Prisma.InputJsonValue,
        aggregateVersion: {
          increment: 1,
        },
      },
    });

    if (update.count !== 1) {
      throw new ConflictException(
        "Match was changed by another operation.",
      );
    }

    await tx.matchParticipant.updateMany({
      where: {
        matchId: match.id,
        status: {
          in: [
            ParticipantStatus.ACTIVE,
            ParticipantStatus.DISCONNECTED,
          ],
        },
      },
      data: {
        status: ParticipantStatus.WITHDRAWN,
        finishedAt: abandonedAt,
        reconnectExpiresAt: null,
      },
    });

    await this.outboxService.enqueue(tx, {
      eventId: randomUUID(),
      eventVersion: 1,
      aggregateVersion: match.aggregateVersion + 1,
      occurredAt: abandonedAt,
      matchId: match.id,
      type: MatchEventType.MATCH_ABANDONED,
      payload: {
        reason: normalizedReason,
        source,
        previousStatus: match.status,
        participantCount: match.participants.length,
        abandonedAt: abandonedAt.toISOString(),
      },
    });

    return {
      matchId: match.id,
      status: MatchStatus.ABANDONED,
      aggregateVersion: match.aggregateVersion + 1,
      abandonedAt: abandonedAt.toISOString(),
      reason: normalizedReason,
      source,
      participantCount: match.participants.length,
    };
  }

  private async executeAbandonment(
    identity: PlayerIdentity | null,
    matchId: string,
    commandId: string,
    reason: string,
    source: AbandonmentSource,
  ) {
    if (!matchId?.trim()) {
      throw new BadRequestException("Match ID is required.");
    }

    if (!commandId?.trim()) {
      throw new BadRequestException("Command ID is required.");
    }

    if (!reason?.trim() || reason.trim().length > 200) {
      throw new BadRequestException(
        "Abandonment reason must contain between 1 and 200 characters.",
      );
    }

    if (source === "HOST" && !identity) {
      throw new ForbiddenException(
        "A player identity is required.",
      );
    }

    const normalizedReason = reason.trim();

    const command: EngineCommand<AbandonMatchPayload> = {
      commandId,
      type: EngineCommandType.ABANDON_MATCH,
      matchId,
      payload: {
        matchId,
        reason: normalizedReason,
        source,
      },
      issuedAt: new Date(),
    };

    const commandContext: EngineCommandContext = {
      actorUserId:
        identity?.type === "ACCOUNT" ? identity.userId : null,
      actorGuestId:
        identity?.type === "GUEST" ? identity.guestId : null,
      isSystemCommand: source === "SYSTEM",
    };

    return this.commandService.execute(
      command,
      commandContext,
      async (tx) => {
        await tx.$queryRaw`
          SELECT "id"
          FROM "GameMatch"
          WHERE "id" = ${matchId}
          FOR UPDATE;
        `;

        const match = await tx.gameMatch.findUnique({
          where: { id: matchId },
          include: {
            room: {
              include: {
                players: true,
              },
            },
            participants: true,
          },
        });

        if (!match) {
          throw new NotFoundException("Match not found.");
        }

        if (source === "HOST") {
          if (!match.room) {
            throw new ForbiddenException(
              "Only the room host can abandon this match.",
            );
          }

          const host = match.room.players.find((player) =>
            identity!.type === "ACCOUNT"
              ? player.userId === identity!.userId
              : player.guestId === identity!.guestId,
          );

          if (!host || match.room.hostPlayerId !== host.id) {
            throw new ForbiddenException(
              "Only the room host can abandon this match.",
            );
          }
        }

        const result = await this.abandonInTransaction(
          tx,
          match,
          normalizedReason,
          source,
        );

        await tx.processedCommand.update({
          where: { commandId },
          data: { matchId: match.id },
        });

        return result;
      },
    );
  }
}
