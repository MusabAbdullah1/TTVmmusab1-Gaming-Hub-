
import {
  BadRequestException,
  ConflictException,
  HttpStatus,
  Injectable,
} from "@nestjs/common";

import { Prisma } from "@hub/database";
import { ApiMessageException } from "../../common/i18n/api-message.exception";
import { randomUUID } from "node:crypto";

import { PlayerIdentity } from "../../platform/players/player-identity.service";

import { EngineCommandService } from "./engine-command.service";
import { GameModuleRegistry } from "./game-module.registry";
import { GameModuleContextFactory } from "./game-module-context.factory";
import { OutboxService } from "./outbox.service";
import { MatchEventType } from "./events/event.types";

import { TimerService } from "./timer.service";

import {
  EngineCommand,
  EngineCommandContext,
  EngineCommandType,
  GameModuleStateUpdate,
  MatchStatus,
  ParticipantStatus,
  ParticipantType,
    TimerType,
} from "./contracts";

interface ParticipantConnectionPayload {
  readonly matchId: string;
  readonly participantId: string;
}

type ConnectionAction = "DISCONNECT" | "RECONNECT";

function isJsonObject(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function normalizeJson(
  value: unknown,
): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  let serialized: string | undefined;

  try {
    serialized = JSON.stringify(value);
  } catch {
    throw new BadRequestException(
      "Game module returned a non-serializable game state.",
    );
  }

  if (serialized === undefined) {
    throw new ApiMessageException(
      "GAME_INITIAL_STATE_NOT_JSON_COMPATIBLE",
      HttpStatus.BAD_REQUEST,
    );
  }

  let normalized: unknown;

  try {
    normalized = JSON.parse(serialized);
  } catch {
    throw new BadRequestException(
      "Game module returned an invalid game state.",
    );
  }

  return normalized === null
    ? Prisma.JsonNull
    : (normalized as Prisma.InputJsonValue);
}

@Injectable()
export class ParticipantConnectionService {
  constructor(
    private readonly commandService: EngineCommandService,
    private readonly moduleRegistry: GameModuleRegistry,
    private readonly outboxService: OutboxService,
    private readonly timerService: TimerService,
  ) {}
  async disconnect(
    identity: PlayerIdentity,
    matchId: string,
    participantId: string,
    commandId: string,
  ) {
    return this.changeConnection(
      identity,
      matchId,
      participantId,
      commandId,
      "DISCONNECT",
    );
  }

  async reconnect(
    identity: PlayerIdentity,
    matchId: string,
    participantId: string,
    commandId: string,
  ) {
    return this.changeConnection(
      identity,
      matchId,
      participantId,
      commandId,
      "RECONNECT",
    );
  }

  private async changeConnection(
    identity: PlayerIdentity,
    matchId: string,
    participantId: string,
    commandId: string,
    action: ConnectionAction,
  ) {
    if (!matchId?.trim()) {
      throw new ApiMessageException("MATCH_ID_REQUIRED", HttpStatus.BAD_REQUEST);
    }

    if (!participantId?.trim()) {
      throw new ApiMessageException("PARTICIPANT_ID_REQUIRED", HttpStatus.BAD_REQUEST);
    }

    if (!commandId?.trim()) {
      throw new ApiMessageException("COMMAND_ID_REQUIRED", HttpStatus.BAD_REQUEST);
    }

    const command: EngineCommand<ParticipantConnectionPayload> = {
      commandId,
      type:
        action === "DISCONNECT"
          ? EngineCommandType.DISCONNECT_PARTICIPANT
          : EngineCommandType.RECONNECT_PARTICIPANT,
      matchId,
      payload: { matchId, participantId },
      issuedAt: new Date(),
    };

    const commandContext: EngineCommandContext = {
      actorUserId:
        identity.type === "ACCOUNT" ? identity.userId : null,
      actorGuestId:
        identity.type === "GUEST" ? identity.guestId : null,
      isSystemCommand: false,
    };

    return this.commandService.execute(
      command,
      commandContext,
      async (tx) => {
        // Lock the match before reading its state.
        await tx.$queryRaw`
          SELECT "id"
          FROM "GameMatch"
          WHERE "id" = ${matchId}
          FOR UPDATE
        `;

        const match = await tx.gameMatch.findUnique({
          where: { id: matchId },
          include: {
            game: true,
            participants: {
              orderBy: [{ joinedAt: "asc" }, { id: "asc" }],
            },
            rounds: {
              orderBy: { roundNumber: "asc" },
            },
          },
        });

        if (!match) {
          throw new ApiMessageException("MATCH_NOT_FOUND", HttpStatus.NOT_FOUND);
        }

        if (match.status !== MatchStatus.IN_PROGRESS) {
          throw new ApiMessageException("MATCH_NOT_IN_PROGRESS_FOR_CONNECTION", HttpStatus.CONFLICT);
        }

        const participant = match.participants.find(
          (item) => item.id === participantId,
        );

        if (!participant) {
          throw new ApiMessageException("PARTICIPANT_NOT_IN_MATCH", HttpStatus.NOT_FOUND);
        }

        const ownsParticipant =
          identity.type === "ACCOUNT"
            ? participant.participantType === ParticipantType.ACCOUNT &&
              participant.userId === identity.userId
            : participant.participantType === ParticipantType.GUEST &&
              participant.guestId === identity.guestId;

        if (!ownsParticipant) {
          throw new ApiMessageException("CANNOT_CHANGE_OTHER_PARTICIPANT_CONNECTION", HttpStatus.FORBIDDEN);
        }

        const expectedStatus =
          action === "DISCONNECT"
            ? ParticipantStatus.ACTIVE
            : ParticipantStatus.DISCONNECTED;

        if (participant.status !== expectedStatus) {
          throw new ApiMessageException(
            action === "DISCONNECT"
              ? "PARTICIPANT_NOT_ACTIVE"
              : "PARTICIPANT_NOT_DISCONNECTED",
            HttpStatus.CONFLICT,
          );
        }

        if (!match.game.enabled) {
          throw new ApiMessageException("GAME_DISABLED", HttpStatus.CONFLICT);
        }

        const gameModule = this.moduleRegistry.get(
          match.game.key,
          match.gameVersion,
        );

        const manifest = gameModule.manifest;

        if (
          manifest.key !== match.game.key ||
          manifest.version !== match.gameVersion ||
          manifest.configVersion !== match.configVersion
        ) {
          throw new ConflictException(
            "Game module version does not match the match snapshot.",
          );
        }

        const settings =
          match.config === null ? {} : match.config;

        if (!isJsonObject(settings)) {
          throw new ApiMessageException(
            "INVALID_MATCH_CONFIGURATION",
            HttpStatus.BAD_REQUEST,
          );
        }

        const now = new Date();
        const gracePeriodMs =
          manifest.reconnectGracePeriodMs ?? 60_000;

        if (
          !Number.isSafeInteger(gracePeriodMs) ||
          gracePeriodMs <= 0
        ) {
          throw new ConflictException(
            "Game module has an invalid reconnect grace period.",
          );
        }

        let nextStatus: ParticipantStatus;
        let disconnectedAt: Date | null;
        let reconnectExpiresAt: Date | null;
        let stateUpdate: GameModuleStateUpdate;
        let eventType: MatchEventType;
        let eventPayload: Record<string, unknown>;

        const context = GameModuleContextFactory.create(
          match,
          settings,
        );

        if (action === "DISCONNECT") {
          disconnectedAt = now;
          reconnectExpiresAt = new Date(
            now.getTime() + gracePeriodMs,
          );
          nextStatus = ParticipantStatus.DISCONNECTED;

          stateUpdate =
            await gameModule.onParticipantDisconnected(
              context,
              participant.id,
            );

          eventType = MatchEventType.PARTICIPANT_DISCONNECTED;

          eventPayload = {
            participantId: participant.id,
            disconnectedAt: disconnectedAt.toISOString(),
            reconnectExpiresAt: reconnectExpiresAt.toISOString(),
            reconnectGracePeriodMs: gracePeriodMs,
          };
        } else {
          if (
            !participant.reconnectExpiresAt ||
            participant.reconnectExpiresAt.getTime() <= now.getTime()
          ) {
            throw new ApiMessageException("RECONNECT_GRACE_PERIOD_EXPIRED", HttpStatus.CONFLICT);
          }

          disconnectedAt = null;
          reconnectExpiresAt = null;
          nextStatus = ParticipantStatus.ACTIVE;

          stateUpdate =
            await gameModule.onParticipantReconnected(
              context,
              participant.id,
            );

          eventType = MatchEventType.PARTICIPANT_RECONNECTED;

          eventPayload = {
            participantId: participant.id,
            reconnectedAt: now.toISOString(),
          };
        }

        const gameState = normalizeJson(stateUpdate?.gameState);

        const matchUpdate = await tx.gameMatch.updateMany({
          where: {
            id: match.id,
            status: MatchStatus.IN_PROGRESS,
            aggregateVersion: match.aggregateVersion,
          },
          data: {
            gameState,
            aggregateVersion: { increment: 1 },
          },
        });

        if (matchUpdate.count !== 1) {
          throw new ConflictException(
            "Match was changed by another operation. Retry with a new command ID.",
          );
        }

        const participantUpdate =
          await tx.matchParticipant.updateMany({
            where: {
              id: participant.id,
              matchId: match.id,
              status: expectedStatus,
              ...(action === "RECONNECT"
                ? { reconnectExpiresAt: { gt: now } }
                : {}),
            },
            data: {
              status: nextStatus,
              disconnectedAt,
              reconnectExpiresAt,
            },
          });

        if (participantUpdate.count !== 1) {
          throw new ConflictException(
            "Participant connection state changed concurrently.",
          );
        }

        if (action === "DISCONNECT") {
          await this.timerService.startInTransaction(
            tx,
            {
              matchId: match.id,
              participantId: participant.id,
              type: TimerType.RECONNECT_TIMER,
              durationMs: gracePeriodMs,
            },
            now,
          );
        } else {
          await this.timerService.cancelReconnectTimersInTransaction(
            tx,
            match.id,
            participant.id,
            now,
          );
        }

        await this.outboxService.enqueue(tx, {
          eventId: randomUUID(),
          eventVersion: 1,
          aggregateVersion: match.aggregateVersion + 1,
          occurredAt: now,
          matchId: match.id,
          type: eventType,
          payload: eventPayload,
        });

        await tx.processedCommand.update({
          where: { commandId },
          data: { matchId: match.id },
        });

        return {
          matchId: match.id,
          participantId: participant.id,
          status: nextStatus,
          aggregateVersion: match.aggregateVersion + 1,
          disconnectedAt: disconnectedAt?.toISOString() ?? null,
          reconnectExpiresAt:
            reconnectExpiresAt?.toISOString() ?? null,
          changedAt: now.toISOString(),
        };
      },
    );
  }
}
