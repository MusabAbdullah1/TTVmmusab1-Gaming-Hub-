import {
  ConflictException,
  Injectable,
  Logger,
  OnApplicationShutdown,
} from "@nestjs/common";
import { Interval } from "@nestjs/schedule";
import { randomUUID } from "crypto";

import {
  MatchTimerEventType as DbTimerEventType,
  TimerStatus,
} from "@hub/database";

import { PrismaService } from "../../database/prisma.service";
import { OutboxService } from "./outbox.service";
import { MatchEventType } from "./events/event.types";

const TIMER_SCAN_INTERVAL_MS = 1_000;
const TIMER_BATCH_LIMIT = 20;

interface ExpiredTimerRow {
  timerId: string;
  matchId: string;
  roundId: string | null;
  participantId: string | null;
  type: string;
  endsAt: Date;
}

@Injectable()
export class TimerSchedulerService
  implements OnApplicationShutdown
{
  private readonly logger = new Logger(
    TimerSchedulerService.name,
  );

  private isShuttingDown = false;
  private inFlightCycle: Promise<void> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {}

  @Interval(TIMER_SCAN_INTERVAL_MS)
  async scanExpiredTimers(): Promise<void> {
    if (this.isShuttingDown || this.inFlightCycle) {
      return;
    }

    const cycle = this.runCycle();
    this.inFlightCycle = cycle;

    try {
      await cycle;
    } finally {
      if (this.inFlightCycle === cycle) {
        this.inFlightCycle = null;
      }
    }
  }

  private async runCycle(): Promise<void> {
    try {
      const processed = await this.processBatch();

      if (processed > 0) {
        this.logger.debug(
          `Processed ${processed} expired timer(s).`,
        );
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unknown timer scheduler error";

      this.logger.error(
        `Timer scheduler cycle failed: ${message}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  private async processBatch(): Promise<number> {
    return this.prisma.$transaction(
      async (tx) => {
        const now = new Date();

        // Lock matches first to keep a consistent lock order
        // across timer operations and match lifecycle transitions.
        const lockedMatches = await tx.$queryRaw<
          Array<{ matchId: string }>
        >`
          SELECT game_match."id" AS "matchId"
          FROM "GameMatch" AS game_match
          WHERE
            game_match."status" = 'IN_PROGRESS'
            AND EXISTS (
              SELECT 1
              FROM "MatchTimer" AS timer
              WHERE
                timer."matchId" = game_match."id"
                AND timer."status" = 'RUNNING'::"TimerStatus"
                AND timer."endsAt" IS NOT NULL
                AND timer."endsAt" <= ${now}
            )
          ORDER BY (
            SELECT MIN(timer."endsAt")
            FROM "MatchTimer" AS timer
            WHERE
              timer."matchId" = game_match."id"
              AND timer."status" = 'RUNNING'::"TimerStatus"
              AND timer."endsAt" IS NOT NULL
              AND timer."endsAt" <= ${now}
          ) ASC, game_match."id" ASC
          LIMIT ${TIMER_BATCH_LIMIT}
          FOR UPDATE OF game_match SKIP LOCKED;
        `;

        const matchIds = lockedMatches.map((match) => match.matchId);

        if (matchIds.length === 0) {
          return 0;
        }

        // Match rows are already locked; now lock their expired timers.
        const expiredTimers = await tx.$queryRaw<
          ExpiredTimerRow[]
        >`
          SELECT
            timer."timerId" AS "timerId",
            timer."matchId" AS "matchId",
            timer."roundId" AS "roundId",
            timer."participantId" AS "participantId",
            timer."type"::TEXT AS "type",
            timer."endsAt" AS "endsAt"
          FROM "MatchTimer" AS timer
          WHERE
            timer."matchId" = ANY(${matchIds}::text[])
            AND timer."status" = 'RUNNING'::"TimerStatus"
            AND timer."endsAt" IS NOT NULL
            AND timer."endsAt" <= ${now}
          ORDER BY timer."endsAt" ASC, timer."timerId" ASC
          LIMIT ${TIMER_BATCH_LIMIT}
          FOR UPDATE OF timer SKIP LOCKED;
        `;

        let processedCount = 0;

        for (const timer of expiredTimers) {
          // Increment the match aggregate version before publishing
          // the timer expiration event.
          const matchUpdate = await tx.gameMatch.updateMany({
            where: {
              id: timer.matchId,
              status: "IN_PROGRESS",
            },
            data: {
              aggregateVersion: {
                increment: 1,
              },
            },
          });

          if (matchUpdate.count !== 1) {
            continue;
          }

          const match = await tx.gameMatch.findUnique({
            where: { id: timer.matchId },
            select: {
              aggregateVersion: true,
            },
          });

          if (!match) {
            throw new ConflictException(
              "Match disappeared while processing an expired timer.",
            );
          }

          const timerUpdate = await tx.matchTimer.updateMany({
            where: {
              timerId: timer.timerId,
              matchId: timer.matchId,
              status: TimerStatus.RUNNING,
              endsAt: { lte: now },
            },
            data: {
              status: TimerStatus.COMPLETED,
              pausedAt: null,
              remainingMs: 0,
            },
          });

          if (timerUpdate.count !== 1) {
            throw new ConflictException(
              `Timer ${timer.timerId} changed while being processed.`,
            );
          }

          await tx.matchTimerEvent.create({
            data: {
              timerId: timer.timerId,
              matchId: timer.matchId,
              eventType: DbTimerEventType.COMPLETED,
              occurredAt: now,
              remainingMs: 0,
              metadata: {
                source: "TIMER_SCHEDULER",
              },
            },
          });

          await this.outbox.enqueue(tx, {
            eventId: randomUUID(),
            eventVersion: 1,
            aggregateVersion: match.aggregateVersion,
            occurredAt: now,
            matchId: timer.matchId,
            type: MatchEventType.TIMER_EXPIRED,
            payload: {
              timerId: timer.timerId,
              matchId: timer.matchId,
              roundId: timer.roundId,
              participantId: timer.participantId,
              type: timer.type,
              expiredAt: timer.endsAt.toISOString(),
            },
          });

          processedCount++;
        }

        return processedCount;
      },
      {
        maxWait: 5_000,
        timeout: 15_000,
      },
    );
  }

  async onApplicationShutdown(): Promise<void> {
    this.isShuttingDown = true;

    if (this.inFlightCycle) {
      this.logger.log(
        "Waiting for the active timer scheduler cycle to finish...",
      );

      await this.inFlightCycle;

      this.logger.log(
        "Active timer scheduler cycle finished.",
      );
    }
  }
}
