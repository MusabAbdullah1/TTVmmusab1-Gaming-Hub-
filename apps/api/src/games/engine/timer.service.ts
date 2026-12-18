
import {
  BadRequestException,
  ConflictException,
  Injectable,
  HttpStatus,
} from "@nestjs/common";
import { ApiMessageException } from "../../common/i18n/api-message.exception";

import {
  MatchTimerEventType as DbTimerEventType,
  Prisma,
} from "@hub/database";

import { PrismaService } from "../../database/prisma.service";
import { GameModuleRegistry } from "./game-module.registry";
import {
  MatchRoundStatus,
  MatchStatus,
  TimerStatus,
  TimerType,
} from "./contracts";
import {
  TimerExtensionRequest,
  TimerPauseRequest,
  TimerResumeRequest,
  TimerStartRequest,
} from "./contracts";

const MAX_TIMER_DURATION_MS = 30 * 24 * 60 * 60 * 1_000;

const ACTIVE_TIMER_STATUSES = [
  TimerStatus.SCHEDULED,
  TimerStatus.RUNNING,
  TimerStatus.PAUSED,
];

@Injectable()
export class TimerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly moduleRegistry: GameModuleRegistry,
  ) {}

  async start(request: TimerStartRequest) {
    return this.prisma.$transaction(async (tx) => {
      return this.startInTransaction(tx, request);
    });
  }

  async startInTransaction(
    tx: Prisma.TransactionClient,
    request: TimerStartRequest,
    occurredAt: Date = new Date(),
  ) {
    this.validateIdentity(request.matchId, "Match ID");
    this.validateDuration(request.durationMs);

    if (!Object.values(TimerType).includes(request.type)) {
      throw new ApiMessageException("UNSUPPORTED_TIMER_TYPE", HttpStatus.BAD_REQUEST);
    }

    if (request.type === TimerType.ROUND_TIMER && !request.roundId) {
      throw new ApiMessageException("ROUND_TIMER_REQUIRES_ROUND_ID", HttpStatus.BAD_REQUEST);
    }

    if (
      (request.type === TimerType.PLAYER_TIMER ||
        request.type === TimerType.RECONNECT_TIMER) &&
      !request.participantId
    ) {
      throw new BadRequestException(
        `${request.type} requires a participantId.`,
      );
    }

    await this.assertMatchInProgress(tx, request.matchId);

    const match = await tx.gameMatch.findUnique({
      where: { id: request.matchId },
      include: { game: true },
    });

    if (!match) {
      throw new ApiMessageException("MATCH_NOT_FOUND", HttpStatus.NOT_FOUND);
    }

    const gameModule = this.moduleRegistry.get(
      match.game.key,
      match.gameVersion,
    );

    if (!gameModule.manifest.supportedTimers.includes(request.type)) {
      throw new BadRequestException(
        `Game module does not support timer type ${request.type}.`,
      );
    }

    if (request.roundId) {
      const round = await tx.matchRound.findFirst({
        where: {
          id: request.roundId,
          matchId: request.matchId,
        },
        select: { id: true, status: true },
      });

      if (!round) {
        throw new ApiMessageException("TIMER_ROUND_NOT_IN_MATCH", HttpStatus.BAD_REQUEST);
      }

      if (
        request.type === TimerType.ROUND_TIMER &&
        round.status !== MatchRoundStatus.IN_PROGRESS
      ) {
        throw new ApiMessageException("ROUND_TIMER_REQUIRES_ACTIVE_ROUND", HttpStatus.CONFLICT);
      }
    }

    if (request.participantId) {
      const participant = await tx.matchParticipant.findFirst({
        where: {
          id: request.participantId,
          matchId: request.matchId,
        },
        select: { id: true },
      });

      if (!participant) {
        throw new ApiMessageException("TIMER_PARTICIPANT_NOT_IN_MATCH", HttpStatus.BAD_REQUEST);
      }
    }

    if (request.type === TimerType.RECONNECT_TIMER) {
      const existingTimer = await tx.matchTimer.findFirst({
        where: {
          matchId: request.matchId,
          participantId: request.participantId,
          type: TimerType.RECONNECT_TIMER,
          status: { in: ACTIVE_TIMER_STATUSES },
        },
        select: { timerId: true },
      });

      if (existingTimer) {
        throw new ApiMessageException("ACTIVE_RECONNECT_TIMER_EXISTS", HttpStatus.CONFLICT);
      }
    }

    const endsAt = new Date(
      occurredAt.getTime() + request.durationMs,
    );

    const timer = await tx.matchTimer.create({
      data: {
        matchId: request.matchId,
        roundId: request.roundId ?? null,
        participantId: request.participantId ?? null,
        type: request.type,
        status: TimerStatus.RUNNING,
        durationMs: request.durationMs,
        startedAt: occurredAt,
        endsAt,
        remainingMs: null,
      },
    });

    await tx.matchTimerEvent.create({
      data: {
        timerId: timer.timerId,
        matchId: timer.matchId,
        eventType: DbTimerEventType.STARTED,
        occurredAt,
        durationMs: timer.durationMs,
      },
    });

    return timer;
  }

  async cancelReconnectTimersInTransaction(
    tx: Prisma.TransactionClient,
    matchId: string,
    participantId: string,
    occurredAt: Date = new Date(),
  ) {
    this.validateIdentity(matchId, "Match ID");
    this.validateIdentity(participantId, "Participant ID");

    const timers = await tx.matchTimer.findMany({
      where: {
        matchId,
        participantId,
        type: TimerType.RECONNECT_TIMER,
        status: { in: ACTIVE_TIMER_STATUSES },
      },
      orderBy: [{ createdAt: "asc" }, { timerId: "asc" }],
    });

    for (const timer of timers) {
      const remainingMs =
        timer.status === TimerStatus.RUNNING && timer.endsAt
          ? Math.max(
              0,
              timer.endsAt.getTime() - occurredAt.getTime(),
            )
          : timer.remainingMs;

      const update = await tx.matchTimer.updateMany({
        where: {
          timerId: timer.timerId,
          matchId,
          status: timer.status,
        },
        data: {
          status: TimerStatus.CANCELLED,
          endsAt: null,
          pausedAt: null,
          remainingMs: null,
        },
      });

      this.assertSingleUpdate(update.count);

      await tx.matchTimerEvent.create({
        data: {
          timerId: timer.timerId,
          matchId,
          eventType: DbTimerEventType.CANCELLED,
          occurredAt,
          remainingMs,
        },
      });
    }

    return timers.length;
  }

  async cancelRoundTimersInTransaction(
    tx: Prisma.TransactionClient,
    matchId: string,
    roundId: string,
    occurredAt: Date = new Date(),
  ) {
    this.validateIdentity(matchId, "Match ID");
    this.validateIdentity(roundId, "Round ID");

    if (
      !(occurredAt instanceof Date) ||
      !Number.isFinite(occurredAt.getTime())
    ) {
      throw new ApiMessageException("INVALID_TIMER_CANCELLATION_TIMESTAMP", HttpStatus.BAD_REQUEST);
    }

    const timers = await tx.matchTimer.findMany({
      where: {
        matchId,
        roundId,
        type: TimerType.ROUND_TIMER,
        status: { in: ACTIVE_TIMER_STATUSES },
      },
      orderBy: [{ createdAt: "asc" }, { timerId: "asc" }],
    });

    for (const timer of timers) {
      const remainingMs =
        timer.status === TimerStatus.RUNNING && timer.endsAt
          ? Math.max(0, timer.endsAt.getTime() - occurredAt.getTime())
          : timer.remainingMs;

      const update = await tx.matchTimer.updateMany({
        where: {
          timerId: timer.timerId,
          matchId,
          roundId,
          status: timer.status,
        },
        data: {
          status: TimerStatus.CANCELLED,
          endsAt: null,
          pausedAt: null,
          remainingMs: null,
        },
      });

      this.assertSingleUpdate(update.count);

      await tx.matchTimerEvent.create({
        data: {
          timerId: timer.timerId,
          matchId,
          eventType: DbTimerEventType.CANCELLED,
          occurredAt,
          remainingMs,
        },
      });
    }

    return timers.length;
  }

  async pause(request: TimerPauseRequest) {
    this.validateTimerIdentity(request);

    return this.prisma.$transaction(async (tx) => {
      await this.assertMatchInProgress(tx, request.matchId);
      const timer = await this.getTimer(tx, request);

      if (timer.status !== TimerStatus.RUNNING || !timer.endsAt) {
        throw new ApiMessageException("TIMER_NOT_RUNNING", HttpStatus.CONFLICT);
      }

      const now = new Date();
      const remainingMs = Math.max(
        0,
        timer.endsAt.getTime() - now.getTime(),
      );

      if (remainingMs === 0) {
        throw new ApiMessageException("TIMER_ALREADY_EXPIRED_CANNOT_PAUSE", HttpStatus.CONFLICT);
      }

      const update = await tx.matchTimer.updateMany({
        where: {
          timerId: timer.timerId,
          matchId: timer.matchId,
          status: TimerStatus.RUNNING,
          endsAt: timer.endsAt,
        },
        data: {
          status: TimerStatus.PAUSED,
          endsAt: null,
          pausedAt: now,
          remainingMs,
        },
      });

      this.assertSingleUpdate(update.count);

      await tx.matchTimerEvent.create({
        data: {
          timerId: timer.timerId,
          matchId: timer.matchId,
          eventType: DbTimerEventType.PAUSED,
          occurredAt: now,
          remainingMs,
        },
      });

      return {
        timerId: timer.timerId,
        status: TimerStatus.PAUSED,
        remainingMs,
        pausedAt: now,
      };
    });
  }

  async resume(request: TimerResumeRequest) {
    this.validateTimerIdentity(request);

    return this.prisma.$transaction(async (tx) => {
      await this.assertMatchInProgress(tx, request.matchId);
      const timer = await this.getTimer(tx, request);

      if (
        timer.status !== TimerStatus.PAUSED ||
        timer.remainingMs === null ||
        timer.remainingMs <= 0
      ) {
        throw new ApiMessageException("TIMER_NOT_PAUSED_WITH_REMAINING_TIME", HttpStatus.CONFLICT);
      }

      const now = new Date();
      const endsAt = new Date(
        now.getTime() + timer.remainingMs,
      );

      const update = await tx.matchTimer.updateMany({
        where: {
          timerId: timer.timerId,
          matchId: timer.matchId,
          status: TimerStatus.PAUSED,
          remainingMs: timer.remainingMs,
        },
        data: {
          status: TimerStatus.RUNNING,
          startedAt: now,
          endsAt,
          pausedAt: null,
          remainingMs: null,
        },
      });

      this.assertSingleUpdate(update.count);

      await tx.matchTimerEvent.create({
        data: {
          timerId: timer.timerId,
          matchId: timer.matchId,
          eventType: DbTimerEventType.RESUMED,
          occurredAt: now,
          remainingMs: timer.remainingMs,
        },
      });

      return {
        timerId: timer.timerId,
        status: TimerStatus.RUNNING,
        startedAt: now,
        endsAt,
      };
    });
  }

  async extend(request: TimerExtensionRequest) {
    this.validateTimerIdentity(request);
    this.validateDuration(request.additionalMs);

    return this.prisma.$transaction(async (tx) => {
      await this.assertMatchInProgress(tx, request.matchId);
      const timer = await this.getTimer(tx, request);

      if (
        timer.status !== TimerStatus.RUNNING &&
        timer.status !== TimerStatus.PAUSED
      ) {
        throw new ApiMessageException("TIMER_NOT_EXTENDABLE", HttpStatus.CONFLICT);
      }

      const nextDuration =
        timer.durationMs + request.additionalMs;

      this.validateDuration(nextDuration);

      const now = new Date();

      if (timer.status === TimerStatus.RUNNING) {
        if (!timer.endsAt || timer.endsAt.getTime() <= now.getTime()) {
          throw new ApiMessageException("EXPIRED_TIMER_CANNOT_EXTEND", HttpStatus.CONFLICT);
        }

        const endsAt = new Date(
          timer.endsAt.getTime() + request.additionalMs,
        );

        const update = await tx.matchTimer.updateMany({
          where: {
            timerId: timer.timerId,
            matchId: timer.matchId,
            status: TimerStatus.RUNNING,
            endsAt: timer.endsAt,
          },
          data: {
            durationMs: nextDuration,
            endsAt,
          },
        });

        this.assertSingleUpdate(update.count);

        await tx.matchTimerEvent.create({
          data: {
            timerId: timer.timerId,
            matchId: timer.matchId,
            eventType: DbTimerEventType.EXTENDED,
            occurredAt: now,
            durationMs: request.additionalMs,
          },
        });

        return {
          timerId: timer.timerId,
          status: TimerStatus.RUNNING,
          durationMs: nextDuration,
          endsAt,
        };
      }

      if (timer.remainingMs === null || timer.remainingMs <= 0) {
        throw new ApiMessageException("PAUSED_TIMER_NO_REMAINING_TIME", HttpStatus.CONFLICT);
      }

      const remainingMs =
        timer.remainingMs + request.additionalMs;

      const update = await tx.matchTimer.updateMany({
        where: {
          timerId: timer.timerId,
          matchId: timer.matchId,
          status: TimerStatus.PAUSED,
          remainingMs: timer.remainingMs,
        },
        data: {
          durationMs: nextDuration,
          remainingMs,
        },
      });

      this.assertSingleUpdate(update.count);

      await tx.matchTimerEvent.create({
        data: {
          timerId: timer.timerId,
          matchId: timer.matchId,
          eventType: DbTimerEventType.EXTENDED,
          occurredAt: now,
          durationMs: request.additionalMs,
          remainingMs,
        },
      });

      return {
        timerId: timer.timerId,
        status: TimerStatus.PAUSED,
        durationMs: nextDuration,
        remainingMs,
      };
    });
  }

  async cancel(request: TimerPauseRequest) {
    this.validateTimerIdentity(request);

    return this.prisma.$transaction(async (tx) => {
      await this.assertMatchInProgress(tx, request.matchId);
      const timer = await this.getTimer(tx, request);

      if (
        timer.status !== TimerStatus.SCHEDULED &&
        timer.status !== TimerStatus.RUNNING &&
        timer.status !== TimerStatus.PAUSED
      ) {
        throw new ApiMessageException("TIMER_NOT_CANCELLABLE", HttpStatus.CONFLICT);
      }

      const now = new Date();

      const update = await tx.matchTimer.updateMany({
        where: {
          timerId: timer.timerId,
          matchId: timer.matchId,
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

      this.assertSingleUpdate(update.count);

      const remainingMs =
        timer.status === TimerStatus.RUNNING
          ? Math.max(
              0,
              (timer.endsAt?.getTime() ?? now.getTime()) -
                now.getTime(),
            )
          : timer.remainingMs;

      await tx.matchTimerEvent.create({
        data: {
          timerId: timer.timerId,
          matchId: timer.matchId,
          eventType: DbTimerEventType.CANCELLED,
          occurredAt: now,
          remainingMs,
        },
      });

      return {
        timerId: timer.timerId,
        status: TimerStatus.CANCELLED,
        cancelledAt: now,
      };
    });
  }

  private async getTimer(
    tx: Prisma.TransactionClient,
    request: { timerId: string; matchId: string },
  ) {
    const timer = await tx.matchTimer.findFirst({
      where: {
        timerId: request.timerId,
        matchId: request.matchId,
      },
    });

    if (!timer) {
      throw new ApiMessageException("TIMER_NOT_FOUND", HttpStatus.NOT_FOUND);
    }

    return timer;
  }

  private async assertMatchInProgress(
    tx: Prisma.TransactionClient,
    matchId: string,
  ): Promise<void> {
    const lockedMatches = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "GameMatch"
      WHERE "id" = ${matchId}
      FOR UPDATE;
    `;

    if (lockedMatches.length === 0) {
      throw new ApiMessageException("MATCH_NOT_FOUND", HttpStatus.NOT_FOUND);
    }

    const match = await tx.gameMatch.findUnique({
      where: { id: matchId },
      select: { status: true },
    });

    if (!match) {
      throw new ApiMessageException("MATCH_NOT_FOUND", HttpStatus.NOT_FOUND);
    }

    if (match.status !== MatchStatus.IN_PROGRESS) {
      throw new ApiMessageException("TIMER_OPERATIONS_REQUIRE_ACTIVE_MATCH", HttpStatus.CONFLICT);
    }
  }

  private validateIdentity(value: string, label: string): void {
    if (typeof value !== "string" || !value.trim()) {
      throw new BadRequestException(`${label} is required.`);
    }
  }

  private validateTimerIdentity(
    request: { timerId: string; matchId: string },
  ): void {
    this.validateIdentity(request.timerId, "Timer ID");
    this.validateIdentity(request.matchId, "Match ID");
  }

  private validateDuration(durationMs: number): void {
    if (
      !Number.isSafeInteger(durationMs) ||
      durationMs < 1 ||
      durationMs > MAX_TIMER_DURATION_MS
    ) {
      throw new ApiMessageException("TIMER_DURATION_INVALID", HttpStatus.BAD_REQUEST);
    }
  }

  private assertSingleUpdate(count: number): void {
    if (count !== 1) {
      throw new ConflictException(
        "Timer was changed by another operation. Reload its state and retry.",
      );
    }
  }
}
