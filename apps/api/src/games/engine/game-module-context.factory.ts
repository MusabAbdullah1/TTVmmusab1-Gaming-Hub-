import { Prisma } from "@hub/database";

import {
  GameModuleContext,
  MatchRoundStatus,
  MatchStatus,
  ParticipantStatus,
  ParticipantType,
} from "./contracts";

type MatchContextSource = Prisma.GameMatchGetPayload<{
  include: {
    game: true;
    participants: true;
    rounds: true;
  };
}>;

function isJsonObject(
  value: unknown,
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

export class GameModuleContextFactory {
  static create(
    match: MatchContextSource,
    settings: Readonly<Record<string, unknown>>,
  ): GameModuleContext {
    return {
      match: {
        identity: {
          matchId: match.id,
          gameId: match.gameId,
          gameKey: match.game.key,
          gameVersion: match.gameVersion,
          roomId: match.roomId,
        },
        config: {
          gameVersion: match.gameVersion,
          configVersion: match.configVersion,
          settings,
          createdAt: match.createdAt,
        },
        lifecycle: {
          status: match.status as MatchStatus,
          createdAt: match.createdAt,
          startedAt: match.startedAt,
          endedAt: match.endedAt,
        },
      },
      participants: match.participants.map((participant) => ({
        identity: {
          participantId: participant.id,
          matchId: participant.matchId,
          type: participant.participantType as ParticipantType,
          userId: participant.userId,
          guestId: participant.guestId,
          displayName: participant.displayName,
        },
        state: {
          status: participant.status as ParticipantStatus,
          joinedAt: participant.joinedAt,
          finishedAt: participant.finishedAt,
          disconnectedAt: participant.disconnectedAt,
          reconnectExpiresAt: participant.reconnectExpiresAt,
        },
        score: {
          finalScore: participant.finalScore,
          placement: participant.placement,
        },
      })),
      rounds: match.rounds.map((round) => ({
        identity: {
          roundId: round.id,
          matchId: round.matchId,
          roundNumber: round.roundNumber,
        },
        lifecycle: {
          status: round.status as MatchRoundStatus,
          startedAt: round.startedAt,
          endsAt: round.endsAt,
          endedAt: round.endedAt,
        },
        metadata: isJsonObject(round.metadata)
          ? round.metadata
          : null,
      })),
      gameState: match.gameState,
    };
  }
}