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
} from "./contracts";

interface SkipRoundPayload {
  readonly matchId: string;
  readonly roundId: string;
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

  throw new BadRequestException("Unsupported player identity type.");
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
export class SkipRoundService {
  constructor(
    private readonly commandService: EngineCommandService,
    private readonly moduleRegistry: GameModuleRegistry,
    private readonly timerService: TimerService,
    private readonly outboxService: OutboxService,
  ) {}

  async skip(
    identity: PlayerIdentity,
    matchId: string,
    roundId: string,
    commandId: string,
  ) {
    assertValidIdentity(identity);

    if (!matchId?.trim() || !roundId?.trim()) {
      throw new BadRequestException("Match ID and round ID are required.");
    }

    const command: EngineCommand<SkipRoundPayload> = {
      commandId,
      type: EngineCommandType.SKIP_ROUND,
      matchId,
      payload: { matchId, roundId },
      issuedAt: new Date(),
    };

    const commandContext: EngineCommandContext = {
      actorUserId: identity.type === "ACCOUNT" ? identity.userId : null,
      actorGuestId: identity.type === "GUEST" ? identity.guestId : null,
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
            room: { include: { players: true } },
            participants: { orderBy: { joinedAt: "asc" } },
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
            "Only an IN_PROGRESS match can skip a round.",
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
            "Only the room host can skip a round.",
          );
        }

        const round = match.rounds.find((item) => item.id === roundId);

        if (!round) {
          throw new NotFoundException("Round not found in this match.");
        }

        const activeRounds = match.rounds.filter(
          (item) => item.status === MatchRoundStatus.IN_PROGRESS,
        );

        if (
          activeRounds.length !== 1 ||
          activeRounds[0].id !== round.id ||
          round.status !== MatchRoundStatus.IN_PROGRESS
        ) {
          throw new ConflictException(
            "The match must have exactly one active round to skip.",
          );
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

        const settings = match.config === null ? {} : match.config;

        if (!isJsonObject(settings)) {
          throw new BadRequestException(
            "Match configuration must be a JSON object.",
          );
        }

        const context = GameModuleContextFactory.create(match, settings);

        const validation = await gameModule.validateRoundSkip(
          context,
          round.id,
        );

        if (!validation.valid) {
          throw new BadRequestException({
            message: validation.reason ?? "Round cannot be skipped.",
            code: validation.code ?? "ROUND_SKIP_REJECTED",
          });
        }

        const proposal = await gameModule.handleRoundSkip(
          context,
          round.id,
        );

        if (
          !proposal ||
          typeof proposal !== "object" ||
          !("gameState" in proposal)
        ) {
          throw new BadRequestException(
            "Game module returned an invalid round skip proposal.",
          );
        }

        const normalizedState = normalizeJson(
          proposal.gameState,
          "round game state",
        );

        let normalizedMetadata: unknown;

        if (proposal.metadata !== undefined) {
          if (!isJsonObject(proposal.metadata)) {
            throw new BadRequestException(
              "Game module returned invalid round metadata.",
            );
          }

          normalizedMetadata = normalizeJson(
            proposal.metadata,
            "round metadata",
          );
        }

        const mergedMetadata =
          normalizedMetadata !== undefined
            ? normalizeJson(
                {
                  ...(isJsonObject(round.metadata) ? round.metadata : {}),
                  ...(isJsonObject(normalizedMetadata) ? normalizedMetadata : {}),
                },
                "round metadata",
              )
            : undefined;
        const skippedAt = new Date();

        const roundUpdate = await tx.matchRound.updateMany({
          where: {
            id: round.id,
            matchId: match.id,
            status: MatchRoundStatus.IN_PROGRESS,
          },
          data: {
            status: MatchRoundStatus.SKIPPED,
            endsAt: null,
            endedAt: skippedAt,
            ...(normalizedMetadata !== undefined
              ? { metadata: mergedMetadata as Prisma.InputJsonValue }
              : {}),
          },
        });

        if (roundUpdate.count !== 1) {
          throw new ConflictException(
            "Round lifecycle changed while skipping the round.",
          );
        }

        await this.timerService.cancelRoundTimersInTransaction(
          tx,
          match.id,
          round.id,
          skippedAt,
        );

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
            aggregateVersion: { increment: 1 },
          },
        });

        if (matchUpdate.count !== 1) {
          throw new ConflictException(
            "Match was changed by another operation. Retry with a new command ID.",
          );
        }

        await this.outboxService.enqueue(tx, {
          eventId: randomUUID(),
          eventVersion: 1,
          aggregateVersion: match.aggregateVersion + 1,
          occurredAt: skippedAt,
          matchId: match.id,
          type: MatchEventType.ROUND_SKIPPED,
          payload: {
            roundId: round.id,
            roundNumber: round.roundNumber,
            skippedAt: skippedAt.toISOString(),
            metadata: mergedMetadata ?? null,
          },
        });

        await tx.processedCommand.update({
          where: { commandId },
          data: { matchId: match.id },
        });

        return {
          matchId: match.id,
          roundId: round.id,
          roundNumber: round.roundNumber,
          status: MatchRoundStatus.SKIPPED,
          aggregateVersion: match.aggregateVersion + 1,
          skippedAt: skippedAt.toISOString(),
        };
      },
    );
  }
}

