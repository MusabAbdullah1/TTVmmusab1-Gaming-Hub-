import { Module } from "@nestjs/common";
import { ThrottlerModule, ThrottlerGuard } from "@nestjs/throttler";

import { GuestsService } from "./guests.service";
import { GuestsController } from "./guests.controller";

@Module({
  imports: [
    ThrottlerModule.forRoot([
      {
        ttl: 60_000,
        limit: 5,
      },
    ]),
  ],
  controllers: [GuestsController],
  providers: [GuestsService, ThrottlerGuard],
  exports: [GuestsService],
})
export class GuestsModule {}