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
import { GameModuleRegistry } from "./game-module.registry";
import { GameModuleContextFactory } from "./game-module-context.factory";
import { OutboxService } from "./outbox.service";
import { TimerService } from "./timer.service";
import { MatchEventType } from "./events/event.types";

import {
  EngineCommand,
  EngineCommandContext,
  EngineCommandType,
  MatchRoundStatus,
  MatchStatus,
  TimerType,
} from "./contracts";

interface StartRoundPayload {
  readonly matchId: string;
}

function isJsonObject(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function assertValidIdentity(identity: PlayerIdentity): void {
  if (
    !identity ||
    typeof identity !== "object" ||
    typeof identity.displayName !== "string" ||
    !identity.displayName.trim()
  ) {
    throw new BadRequestException("Invalid player identity.");
  }

  if (identity.type === "ACCOUNT") {
    if (
      typeof identity.userId !== "string" ||
      !identity.userId.trim() ||
      identity.guestId !== null
    ) {
      throw new BadRequestException("Invalid account identity.");
    }
    return;
  }

  if (identity.type === "GUEST") {
    if (
      typeof identity.guestId !== "string" ||
      !identity.guestId.trim() ||
      identity.userId !== null
    ) {
      throw new BadRequestException("Invalid guest identity.");
    }
    return;
  }

  throw new BadRequestException("Unsupported player identity.");
}
function normalizeJson(value: unknown, fieldName: string): unknown {
  let serialized: string | undefined;

  try {
    serialized = JSON.stringify(value);
  } catch {
    throw new BadRequestException(
      `Game module returned invalid ${fieldName}.`,
    );
  }

  if (serialized === undefined) {
    throw new BadRequestException(
      `Game module must return JSON-compatible ${fieldName}.`,
    );
  }

  return JSON.parse(serialized);
}

@Injectable()
export class StartRoundService {
  constructor(
    private readonly commandService: EngineCommandService,
    private readonly moduleRegistry: GameModuleRegistry,
    private readonly timerService: TimerService,
    private readonly outboxService: OutboxService,
  ) {}

  async start(
    identity: PlayerIdentity,
    matchId: string,
    commandId: string,
  ) {
    assertValidIdentity(identity);

    if (!matchId?.trim()) {
      throw new BadRequestException("Match ID is required.");
    }

    const command: EngineCommand<StartRoundPayload> = {
      commandId,
      type: EngineCommandType.START_ROUND,
      matchId,
      payload: { matchId },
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
        const matchReference = await tx.gameMatch.findUnique({
          where: { id: matchId },
          select: { roomId: true },
        });

        if (!matchReference) {
          throw new NotFoundException("Match not found.");
        }

        if (!matchReference.roomId) {
          throw new BadRequestException(
            "Match has no room associated with it.",
          );
        }

        const lockedRooms = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "GameRoom"
          WHERE "id" = ${matchReference.roomId}
          FOR UPDATE;
        `;

        if (lockedRooms.length !== 1) {
          throw new NotFoundException("Room not found.");
        }

        const lockedMatches = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id"
          FROM "GameMatch"
          WHERE "id" = ${matchId}
          FOR UPDATE;
        `;

        if (lockedMatches.length !== 1) {
          throw new NotFoundException("Match not found.");
        }

        const match = await tx.gameMatch.findUnique({
          where: { id: matchId },
          include: {
            game: true,
            room: {
              include: {
                players: true,
              },
            },
            participants: {
              orderBy: { joinedAt: "asc" },
            },
            rounds: true,
          },
        });

        if (!match) {
          throw new NotFoundException("Match not found.");
        }

        if (match.roomId !== matchReference.roomId) {
          throw new ConflictException(
            "Match room changed while acquiring locks.",
          );
        }

        if (match.status !== MatchStatus.IN_PROGRESS) {
          throw new ConflictException(
            "Only an IN_PROGRESS match can start a round.",
          );
        }

        if (!match.room) {
          throw new BadRequestException(
            "Match has no room associated with it.",
          );
        }

        const host = match.room.players.find((player) =>
          identity.type === "ACCOUNT"
            ? player.userId === identity.userId
            : player.guestId === identity.guestId,
        );

        if (!host || match.room.hostPlayerId !== host.id) {
          throw new ForbiddenException(
            "Only the room host can start a round.",
          );
        }

        const orderedRounds = [...match.rounds].sort(
          (a, b) => a.roundNumber - b.roundNumber,
        );

        for (let index = 0; index < orderedRounds.length; index += 1) {
          const round = orderedRounds[index];

          if (round.roundNumber !== index + 1) {
            throw new ConflictException(
              "Match rounds contain a numbering gap.",
            );
          }

          if (round.status === MatchRoundStatus.IN_PROGRESS) {
            throw new ConflictException(
              "A round is already in progress.",
            );
          }

          if (
            round.status !== MatchRoundStatus.COMPLETED &&
            round.status !== MatchRoundStatus.SKIPPED
          ) {
            throw new ConflictException(
              "All previous rounds must be COMPLETED or SKIPPED.",
            );
          }
        }

        const roundNumber = orderedRounds.length + 1;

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
          throw new BadRequestException(
            "Match configuration must be a JSON object.",
          );
        }

        const context = GameModuleContextFactory.create(
          match,
          settings,
        );

        const validation = await gameModule.validateRoundStart(
          context,
          roundNumber,
        );

        if (!validation.valid) {
          throw new BadRequestException({
            message:
              validation.reason ?? "Round cannot be started.",
            code: validation.code ?? "ROUND_START_REJECTED",
          });
        }

        const proposal = await gameModule.createRoundInitialState(
          context,
          roundNumber,
        );

        if (
          !proposal ||
          typeof proposal !== "object" ||
          !("gameState" in proposal)
        ) {
          throw new BadRequestException(
            "Game module returned an invalid round proposal.",
          );
        }

        if (
          proposal.durationMs !== undefined &&
          (
            !Number.isSafeInteger(proposal.durationMs) ||
            proposal.durationMs < 1 ||
            proposal.durationMs > 30 * 24 * 60 * 60 * 1_000
          )
        ) {
          throw new BadRequestException(
            "Game module returned an invalid round duration.",
          );
        }

        const normalizedState = normalizeJson(
          proposal.gameState,
          "round game state",
        );

        let normalizedMetadata: unknown = null;

        if (proposal.metadata !== undefined) {
          if (!isJsonObject(proposal.metadata)) {
            throw new BadRequestException(
              "Round metadata must be a JSON object.",
            );
          }

          normalizedMetadata = normalizeJson(
            proposal.metadata,
            "round metadata",
          );
        }

        const startedAt = new Date();

        const matchUpdate = await tx.gameMatch.updateMany({
          where: {
            id: match.id,
            status: MatchStatus.IN_PROGRESS,
            aggregateVersion: match.aggregateVersion,
          },
          data: {
            gameState:
              normalizedState === null
                ? Prisma.JsonNull
                : (normalizedState as Prisma.InputJsonValue),
            aggregateVersion: {
              increment: 1,
            },
          },
        });

        if (matchUpdate.count !== 1) {
          throw new ConflictException(
            "Match was changed by another operation. Retry with a new command ID.",
          );
        }

        const round = await tx.matchRound.create({
          data: {
            matchId: match.id,
            roundNumber,
            status: MatchRoundStatus.IN_PROGRESS,
            startedAt,
            endsAt: null,
            endedAt: null,
            ...(normalizedMetadata !== null
              ? { metadata: normalizedMetadata as Prisma.InputJsonValue }
              : {}),
          },
        });

        let timer: Awaited<
          ReturnType<TimerService["startInTransaction"]>
        > | null = null;

        if (proposal.durationMs !== undefined) {
          timer = await this.timerService.startInTransaction(
            tx,
            {
              matchId: match.id,
              roundId: round.id,
              type: TimerType.ROUND_TIMER,
              durationMs: proposal.durationMs,
            },
            startedAt,
          );

          await tx.matchRound.update({
            where: { id: round.id },
            data: { endsAt: timer.endsAt },
          });
        }

        await this.outboxService.enqueue(tx, {
          eventId: randomUUID(),
          eventVersion: 1,
          aggregateVersion: match.aggregateVersion + 1,
          occurredAt: startedAt,
          matchId: match.id,
          type: MatchEventType.ROUND_STARTED,
          payload: {
            roundId: round.id,
            roundNumber,
            startedAt: startedAt.toISOString(),
            endsAt: timer?.endsAt?.toISOString() ?? null,
            durationMs: proposal.durationMs ?? null,
          },
        });

        await tx.processedCommand.update({
          where: { commandId },
          data: { matchId: match.id },
        });

        return {
          matchId: match.id,
          roundId: round.id,
          roundNumber,
          status: MatchRoundStatus.IN_PROGRESS,
          aggregateVersion: match.aggregateVersion + 1,
          startedAt: startedAt.toISOString(),
          endsAt: timer?.endsAt?.toISOString() ?? null,
          timerId: timer?.timerId ?? null,
        };
      },
    );
  }
}





