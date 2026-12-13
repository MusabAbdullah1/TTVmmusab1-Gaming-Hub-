import {
  BadRequestException,
  ConflictException,
  Injectable,
} from "@nestjs/common";

import { Prisma } from "@hub/database";

import { TimerService } from "./timer.service";
import { MatchRoundStatus } from "./contracts";

interface RoundResultProposalInput {
  readonly roundId: string;
  readonly results: readonly {
    readonly participantId: string;
    readonly scoreDelta: number;
    readonly placement: number | null;
    readonly metadata?: Record<string, unknown>;
  }[];
  readonly metadata?: Record<string, unknown>;
}

interface RoundParticipantSource {
  readonly id: string;
  readonly finalScore: number;
}

interface RoundSource {
  readonly id: string;
  readonly roundNumber: number;
  readonly status: string;
  readonly metadata: Prisma.JsonValue | null;
}

interface NormalizedRoundResult {
  readonly participantId: string;
  readonly scoreDelta: number;
  readonly placement: number | null;
  readonly isWinner: boolean;
  readonly metadata?: Prisma.InputJsonValue;
}

@Injectable()
export class RoundResultService {
  constructor(
    private readonly timerService: TimerService,
  ) {}

  async completeInTransaction(
    tx: Prisma.TransactionClient,
    matchId: string,
    round: RoundSource,
    participants: readonly RoundParticipantSource[],
    proposal: RoundResultProposalInput,
    now: Date,
  ) {
    if (
      !proposal ||
      typeof proposal.roundId !== "string" ||
      !proposal.roundId.trim() ||
      proposal.roundId !== round.id ||
      !Array.isArray(proposal.results) ||
      round.status !== MatchRoundStatus.IN_PROGRESS
    ) {
      throw new BadRequestException(
        "Invalid round result proposal or round state.",
      );
    }

    if (
      typeof matchId !== "string" ||
      !matchId.trim() ||
      typeof round.id !== "string" ||
      !round.id.trim() ||
      !(now instanceof Date) ||
      !Number.isFinite(now.getTime())
    ) {
      throw new BadRequestException(
        "Invalid match, round, or completion timestamp.",
      );
    }

    const participantIds = new Set(
      participants.map((participant) => participant.id),
    );

    if (
      participants.some(
        (participant) =>
          typeof participant.id !== "string" ||
          !participant.id.trim() ||
          !Number.isInteger(participant.finalScore) ||
          participant.finalScore < -2_147_483_648 ||
          participant.finalScore > 2_147_483_647,
      ) ||
      participantIds.size !== participants.length
    ) {
      throw new BadRequestException(
        "Match participants contain invalid or duplicated data.",
      );
    }

    const received = new Set<string>();

    const prepared = proposal.results.map((result) => {
      if (
        !result ||
        typeof result.participantId !== "string" ||
        !result.participantId.trim() ||
        !participantIds.has(result.participantId) ||
        received.has(result.participantId)
      ) {
        throw new BadRequestException(
          "Round results contain an unknown or duplicated participant.",
        );
      }

      received.add(result.participantId);

      this.validateInt32(result.scoreDelta, "Round score delta");

      if (result.placement !== null) {
        if (
          !Number.isSafeInteger(result.placement) ||
          result.placement < 1 ||
          result.placement > 2_147_483_647
        ) {
          throw new BadRequestException(
            "Round placement must be null or a positive 32-bit integer.",
          );
        }
      }

      return {
        participantId: result.participantId,
        scoreDelta: result.scoreDelta,
        placement: result.placement,
        metadata: this.normalizeMetadata(
          result.metadata,
          "Round participant metadata",
        ),
      };
    });

    const placements = Array.from(
      new Set(
        prepared
          .map((result) => result.placement)
          .filter((value): value is number => value !== null),
      ),
    ).sort((a, b) => a - b);

    for (let index = 0; index < placements.length; index += 1) {
      if (placements[index] !== index + 1) {
        throw new BadRequestException(
          "Round placements must use dense ranking starting at 1.",
        );
      }
    }

    const firstPlacement = placements[0] ?? null;

    const results: NormalizedRoundResult[] = prepared.map(
      (result) => ({
        ...result,
        isWinner:
          firstPlacement !== null &&
          result.placement === firstPlacement,
      }),
    );

    const roundMetadata = this.normalizeMetadata(
      proposal.metadata,
      "Round metadata",
    );

    for (const result of results) {
      const participant = participants.find(
        (item) => item.id === result.participantId,
      );

      if (!participant) {
        throw new BadRequestException(
          "Round result participant was not found.",
        );
      }

      const nextScore =
        participant.finalScore + result.scoreDelta;

      this.validateInt32(
        nextScore,
        "Updated participant score",
      );

      const updated = await tx.matchParticipant.updateMany({
        where: {
          id: participant.id,
          matchId,
          finalScore: participant.finalScore,
        },
        data: {
          finalScore: nextScore,
        },
      });

      if (updated.count !== 1) {
        throw new ConflictException(
          "Participant score changed while recording round results.",
        );
      }
    }

    if (results.length > 0) {
      await tx.matchRoundResult.createMany({
        data: results.map((result) => ({
          roundId: round.id,
          matchId,
          participantId: result.participantId,
          scoreDelta: result.scoreDelta,
          placement: result.placement,
          isWinner: result.isWinner,
          completedAt: now,
          ...(result.metadata !== undefined
            ? { metadata: result.metadata }
            : {}),
        })),
      });
    }

    const mergedMetadata =
      roundMetadata !== undefined
        ? this.normalizeJson(
            {
              ...(this.isJsonObject(round.metadata)
                ? round.metadata
                : {}),
              ...(this.isJsonObject(roundMetadata) ? roundMetadata : {}),
            },
            "Round metadata",
          )
        : undefined;

    const roundUpdate = await tx.matchRound.updateMany({
      where: {
        id: round.id,
        matchId,
        status: MatchRoundStatus.IN_PROGRESS,
      },
      data: {
        status: MatchRoundStatus.COMPLETED,
        endsAt: null,
        endedAt: now,
        ...(mergedMetadata !== undefined
          ? { metadata: mergedMetadata }
          : {}),
      },
    });

    if (roundUpdate.count !== 1) {
      throw new ConflictException(
        "Round lifecycle changed while recording results.",
      );
    }

    await this.timerService.cancelRoundTimersInTransaction(
      tx,
      matchId,
      round.id,
      now,
    );

    return {
      roundEventPayload: {
        roundId: round.id,
        roundNumber: round.roundNumber,
        completedAt: now.toISOString(),
        results: results.map((result) => ({
          participantId: result.participantId,
          scoreDelta: result.scoreDelta,
          placement: result.placement,
          isWinner: result.isWinner,
        })),
      },
    };
  }

  private validateInt32(
    value: number,
    description: string,
  ): void {
    if (
      !Number.isInteger(value) ||
      value < -2_147_483_648 ||
      value > 2_147_483_647
    ) {
      throw new BadRequestException(
        `${description} must be a valid 32-bit integer.`,
      );
    }
  }

  private isJsonObject(
    value: unknown,
  ): value is Record<string, unknown> {
    return (
      typeof value === "object" &&
      value !== null &&
      !Array.isArray(value)
    );
  }

  private normalizeJson(
    value: unknown,
    description: string,
  ): Prisma.InputJsonValue {
    let serialized: string | undefined;

    try {
      serialized = JSON.stringify(value);
    } catch {
      throw new BadRequestException(
        `${description} must contain valid JSON data.`,
      );
    }

    if (serialized === undefined) {
      throw new BadRequestException(
        `${description} must contain valid JSON data.`,
      );
    }

    try {
      return JSON.parse(serialized) as Prisma.InputJsonValue;
    } catch {
      throw new BadRequestException(
        `${description} must contain valid JSON data.`,
      );
    }
  }

  private normalizeMetadata(
    value: unknown,
    description: string,
  ): Prisma.InputJsonValue | undefined {
    if (value === undefined) {
      return undefined;
    }

    if (!this.isJsonObject(value)) {
      throw new BadRequestException(
        `${description} must be a JSON object.`,
      );
    }

    return this.normalizeJson(value, description);
  }
}

