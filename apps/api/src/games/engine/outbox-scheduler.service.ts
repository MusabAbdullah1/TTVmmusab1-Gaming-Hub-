
import {
  Injectable,
  Logger,
  OnApplicationShutdown,
} from "@nestjs/common";
import { Interval } from "@nestjs/schedule";

import { OutboxDispatcherService } from "./outbox-dispatcher.service";

const OUTBOX_DISPATCH_INTERVAL_MS = 1_000;
const OUTBOX_BATCH_LIMIT = 20;

@Injectable()
export class OutboxSchedulerService
  implements OnApplicationShutdown
{
  private readonly logger = new Logger(
    OutboxSchedulerService.name,
  );

  private isShuttingDown = false;
  private inFlightDispatch: Promise<void> | null = null;

  constructor(
    private readonly dispatcher: OutboxDispatcherService,
  ) {}

  @Interval(OUTBOX_DISPATCH_INTERVAL_MS)
  async dispatchOutbox(): Promise<void> {
    if (this.isShuttingDown || this.inFlightDispatch) {
      return;
    }

    const dispatchPromise = this.runDispatchCycle();
    this.inFlightDispatch = dispatchPromise;

    try {
      await dispatchPromise;
    } finally {
      if (this.inFlightDispatch === dispatchPromise) {
        this.inFlightDispatch = null;
      }
    }
  }

  private async runDispatchCycle(): Promise<void> {
    try {
      const results = await this.dispatcher.dispatchBatch(
        OUTBOX_BATCH_LIMIT,
      );

      const failedCount = results.filter(
        (result) => !result.success,
      ).length;

      if (failedCount > 0) {
        this.logger.warn(
          `Outbox batch completed with ${failedCount} failed event(s) out of ${results.length}.`,
        );
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unknown outbox scheduler error";

      this.logger.error(
        `Outbox dispatch cycle failed: ${message}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  async onApplicationShutdown(): Promise<void> {
    this.isShuttingDown = true;

    if (this.inFlightDispatch) {
      this.logger.log(
        "Waiting for the active Outbox dispatch cycle to finish...",
      );

      await this.inFlightDispatch;

      this.logger.log(
        "Active Outbox dispatch cycle finished.",
      );
    }
  }
}
