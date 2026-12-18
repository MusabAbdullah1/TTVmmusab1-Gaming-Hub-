import { HttpStatus, Injectable } from "@nestjs/common";
import { ApiMessageException } from "../common/i18n/api-message.exception";
import { PrismaService } from "../database/prisma.service";

type StatisticsPeriod = "all" | "7d" | "30d" | "90d";

@Injectable()
export class StatisticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getUserStatistics(
    userId: string,
    periodValue = "all",
    gameId?: string,
  ) {
    const period = this.parsePeriod(periodValue);
    const since = this.getPeriodStart(period);

    const where = {
      status: "COMPLETED" as const,
      participants: {
        some: {
          userId,
          status: "COMPLETED" as const,
        },
      },
      ...(since ? { endedAt: { gte: since } } : {}),
      ...(gameId ? { gameId } : {}),
    };

    const [matches, pointAccount] = await Promise.all([
      this.prisma.gameMatch.findMany({
        where,
        orderBy: [{ endedAt: "desc" }, { createdAt: "desc" }],
        include: {
          game: {
            select: {
              id: true,
              key: true,
              name: true,
              imageUrl: true,
            },
          },
          participants: {
            where: {
              status: "COMPLETED",
            },
            select: {
              userId: true,
              displayName: true,
              participantType: true,
              finalScore: true,
              placement: true,
            },
          },
        },
      }),
      this.prisma.pointAccount.findUnique({
        where: { userId },
        select: { balance: true },
      }),
    ]);

    const games = new Map<
      string,
      {
        game: (typeof matches)[number]["game"];
        totalMatches: number;
        wins: number;
        losses: number;
        draws: number;
        bestScore: number | null;
      }
    >();

    let wins = 0;
    let losses = 0;
    let draws = 0;

    const completedResults = matches
      .map((match) => {
        const participant = match.participants.find(
          (entry) => entry.userId === userId,
        );

        if (!participant || participant.placement === null) {
          return null;
        }

        const firstPlaceCount = match.participants.filter(
          (entry) => entry.placement === 1,
        ).length;

        let outcome: "WIN" | "LOSS" | "DRAW";

        if (participant.placement === 1 && firstPlaceCount === 1) {
          outcome = "WIN";
          wins++;
        } else if (participant.placement === 1 && firstPlaceCount > 1) {
          outcome = "DRAW";
          draws++;
        } else {
          outcome = "LOSS";
          losses++;
        }

        const gameStats = games.get(match.gameId) ?? {
          game: match.game,
          totalMatches: 0,
          wins: 0,
          losses: 0,
          draws: 0,
          bestScore: null,
        };

        gameStats.totalMatches++;

        if (outcome === "WIN") gameStats.wins++;
        if (outcome === "LOSS") gameStats.losses++;
        if (outcome === "DRAW") gameStats.draws++;

        gameStats.bestScore =
          gameStats.bestScore === null
            ? participant.finalScore
            : Math.max(gameStats.bestScore, participant.finalScore);

        games.set(match.gameId, gameStats);

        return {
          matchId: match.id,
          game: match.game,
          outcome,
          score: participant.finalScore,
          placement: participant.placement,
          endedAt: match.endedAt,
        };
      })
      .filter((result) => result !== null);

    const totalMatches = completedResults.length;
    const winRate =
      totalMatches > 0
        ? Number(((wins / totalMatches) * 100).toFixed(2))
        : 0;

    const chronologicalResults = [...completedResults].reverse();
    let cumulativeWins = 0;

    const winRateTimeline = chronologicalResults.map((result, index) => {
      if (result.outcome === "WIN") cumulativeWins++;

      return {
        matchNumber: index + 1,
        winRate: Number(
          ((cumulativeWins / (index + 1)) * 100).toFixed(2),
        ),
        endedAt: result.endedAt,
      };
    });

    const gameStatistics = Array.from(games.values())
      .map((game) => ({
        ...game,
        winRate:
          game.totalMatches > 0
            ? Number(((game.wins / game.totalMatches) * 100).toFixed(2))
            : 0,
      }))
      .sort(
        (a, b) =>
          b.totalMatches - a.totalMatches ||
          a.game.name.localeCompare(b.game.name),
      );

    return {
      period,
      gameId: gameId || null,
      summary: {
        totalMatches,
        wins,
        losses,
        draws,
        winRate,
        currentPointsBalance: pointAccount?.balance ?? 0,
      },
      resultsChart: {
        wins,
        losses,
        draws,
      },
      winRateTimeline,
      games: gameStatistics,
      recentMatches: completedResults.slice(0, 5),
    };
  }

  async getStatisticsSummary(
    userId: string,
    periodValue = "all",
  ) {
    const statistics = await this.getUserStatistics(userId, periodValue);
    return {
      period: statistics.period,
      summary: statistics.summary,
    };
  }

  async getGameStatistics(
    userId: string,
    periodValue = "all",
  ) {
    const statistics = await this.getUserStatistics(userId, periodValue);
    return {
      period: statistics.period,
      games: statistics.games,
    };
  }

  async getStatisticsCharts(
    userId: string,
    periodValue = "all",
    gameId?: string,
  ) {
    const statistics = await this.getUserStatistics(
      userId,
      periodValue,
      gameId,
    );

    return {
      period: statistics.period,
      gameId: statistics.gameId,
      resultsChart: statistics.resultsChart,
      winRateTimeline: statistics.winRateTimeline,
    };
  }

  async getGameDetails(
    userId: string,
    gameId: string,
    periodValue = "all",
  ) {
    if (!gameId?.trim()) {
      throw new ApiMessageException("GAME_ID_REQUIRED", HttpStatus.BAD_REQUEST);
    }

    const statistics = await this.getUserStatistics(
      userId,
      periodValue,
      gameId,
    );

    return {
      period: statistics.period,
      game: statistics.games[0] ?? null,
      resultsChart: statistics.resultsChart,
      winRateTimeline: statistics.winRateTimeline,
      recentMatches: statistics.recentMatches,
    };
  }
  async getMatchHistory(
    userId: string,
    options: {
      period?: string;
      gameId?: string;
      outcome?: string;
      order?: string;
      cursor?: string;
      limit?: number;
    } = {},
  ) {
    const period = this.parsePeriod(options.period ?? "all");
    const order = options.order ?? "newest";
    const outcome = options.outcome ?? "all";
    const limit = Math.min(Math.max(Number(options.limit) || 20, 1), 20);

    if (order !== "newest" && order !== "oldest") {
      throw new ApiMessageException("INVALID_MATCH_ORDER", HttpStatus.BAD_REQUEST);
    }

    const allowedOutcomes = [
      "all",
      "WIN",
      "LOSS",
      "DRAW",
      "CANCELLED",
      "INCOMPLETE",
    ];

    if (!allowedOutcomes.includes(outcome)) {
      throw new ApiMessageException("INVALID_MATCH_OUTCOME_FILTER", HttpStatus.BAD_REQUEST);
    }

    const since = this.getPeriodStart(period);
    const direction = order === "newest" ? "desc" : "asc";
    const batchSize = 100;
    let scanCursor = options.cursor;
    let exhausted = false;

    const items: Array<{
      matchId: string;
      game: {
        id: string;
        key: string;
        name: string;
        imageUrl: string | null;
      };
      status: string;
      outcome: "WIN" | "LOSS" | "DRAW" | "CANCELLED" | "INCOMPLETE";
      createdAt: Date;
      endedAt: Date | null;
      playerResult: {
        score: number;
        placement: number | null;
      } | null;
      participants: Array<{
        displayName: string;
        participantType: string;
        status: string;
        score: number;
        placement: number | null;
      }>;
    }> = [];

    while (items.length <= limit && !exhausted) {
      const matches = await this.prisma.gameMatch.findMany({
        where: {
          ...(options.gameId ? { gameId: options.gameId } : {}),
          ...(since ? { createdAt: { gte: since } } : {}),
          participants: {
            some: { userId },
          },
          ...(outcome === "CANCELLED"
            ? { status: "CANCELLED" as const }
            : outcome === "INCOMPLETE"
              ? {
                  status: {
                    in: ["CREATED", "IN_PROGRESS", "ABANDONED"] as const,
                  },
                }
              : ["WIN", "LOSS", "DRAW"].includes(outcome)
                ? { status: "COMPLETED" as const }
                : {}),
        },
        orderBy: [{ createdAt: direction }, { id: direction }],
        ...(scanCursor
          ? {
              cursor: { id: scanCursor },
              skip: 1,
            }
          : {}),
        take: batchSize,
        include: {
          game: {
            select: {
              id: true,
              key: true,
              name: true,
              imageUrl: true,
            },
          },
          participants: {
            select: {
              id: true,
              userId: true,
              displayName: true,
              participantType: true,
              status: true,
              finalScore: true,
              placement: true,
            },
          },
        },
      });

      if (matches.length === 0) {
        exhausted = true;
        break;
      }

      for (const match of matches) {
        const participant = match.participants.find(
          (entry) => entry.userId === userId,
        );

        const completedParticipants = match.participants.filter(
          (entry) => entry.status === "COMPLETED",
        );
        const firstPlaceCount = completedParticipants.filter(
          (entry) => entry.placement === 1,
        ).length;

        let matchOutcome:
          | "WIN"
          | "LOSS"
          | "DRAW"
          | "CANCELLED"
          | "INCOMPLETE";

        if (match.status === "CANCELLED") {
          matchOutcome = "CANCELLED";
        } else if (match.status !== "COMPLETED") {
          matchOutcome = "INCOMPLETE";
        } else if (!participant || participant.placement === null) {
          matchOutcome = "INCOMPLETE";
        } else if (participant.placement === 1 && firstPlaceCount > 1) {
          matchOutcome = "DRAW";
        } else if (participant.placement === 1) {
          matchOutcome = "WIN";
        } else {
          matchOutcome = "LOSS";
        }

        if (outcome !== "all" && matchOutcome !== outcome) {
          continue;
        }

        items.push({
          matchId: match.id,
          game: match.game,
          status: match.status,
          outcome: matchOutcome,
          createdAt: match.createdAt,
          endedAt: match.endedAt,
          playerResult: participant
            ? {
                score: participant.finalScore,
                placement: participant.placement,
              }
            : null,
          participants: match.participants.map((entry) => ({
            displayName: entry.displayName,
            participantType: entry.participantType,
            status: entry.status,
            score: entry.finalScore,
            placement: entry.placement,
          })),
        });

        if (items.length > limit) break;
      }

      scanCursor = matches[matches.length - 1].id;
      if (matches.length < batchSize) exhausted = true;
    }

    const hasMore = items.length > limit;
    const visibleItems = items.slice(0, limit);

    return {
      period,
      order,
      outcome,
      items: visibleItems,
      nextCursor: hasMore
        ? visibleItems[visibleItems.length - 1]?.matchId ?? null
        : null,
      hasMore,
    };
  }
  private parsePeriod(value: string): StatisticsPeriod {
    const allowed: StatisticsPeriod[] = ["all", "7d", "30d", "90d"];

    if (!allowed.includes(value as StatisticsPeriod)) {
      throw new ApiMessageException("INVALID_STATISTICS_PERIOD", HttpStatus.BAD_REQUEST);
    }

    return value as StatisticsPeriod;
  }

  private getPeriodStart(period: StatisticsPeriod): Date | null {
    if (period === "all") return null;

    const days = period === "7d" ? 7 : period === "30d" ? 30 : 90;
    const date = new Date();
    date.setDate(date.getDate() - days);

    return date;
  }
}





