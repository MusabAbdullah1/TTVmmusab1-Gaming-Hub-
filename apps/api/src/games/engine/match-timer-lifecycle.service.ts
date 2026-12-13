import { ConflictException, Injectable } from "@nestjs/common";
import {
  MatchTimerEventType,
  Prisma,
} from "@hub/database";

import { TimerStatus } from "./contracts";

@Injectable()
export class MatchTimerLifecycleService {
  async cancelActiveTimers(
    tx: Prisma.TransactionClient,
    matchId: string,
    occurredAt: Date,
    reason: "MATCH_COMPLETED" | "MATCH_CANCELLED" | "MATCH_ABANDONED",
  ): Promise<number> {
    const timers = await tx.matchTimer.findMany({
      where: {
        matchId,
        status: {
          in: [
            TimerStatus.SCHEDULED,
            TimerStatus.RUNNING,
            TimerStatus.PAUSED,
          ],
        },
      },
      orderBy: {
        createdAt: "asc",
      },
    });

    let cancelledCount = 0;

    for (const timer of timers) {
      const remainingMs =
        timer.status === TimerStatus.RUNNING && timer.endsAt
          ? Math.max(
              0,
              timer.endsAt.getTime() - occurredAt.getTime(),
            )
          : timer.status === TimerStatus.PAUSED
            ? timer.remainingMs
            : null;

      const update = await tx.matchTimer.updateMany({
        where: {
          timerId: timer.timerId,
          matchId,
          status: timer.status,
          ...(timer.status === TimerStatus.RUNNING
            ? { endsAt: timer.endsAt }
            : timer.status === TimerStatus.PAUSED
              ? { remainingMs: timer.remainingMs }
              : {}),
        },
        data: {
          status: TimerStatus.CANCELLED,
          endsAt: null,
          pausedAt: null,
          remainingMs: null,
        },
      });

      if (update.count !== 1) {
        throw new ConflictException("An active timer changed during match lifecycle transition.");
      }

      await tx.matchTimerEvent.create({
        data: {
          timerId: timer.timerId,
          matchId,
          eventType: MatchTimerEventType.CANCELLED,
          occurredAt,
          remainingMs,
          metadata: {
            source: "MATCH_LIFECYCLE",
            reason,
          },
        },
      });

      cancelledCount += 1;
    }

    return cancelledCount;
  }
}


