import { Module, forwardRef } from "@nestjs/common";

import { RoomsModule } from "../rooms/rooms.module";
import { GuestsModule } from "../guests/guests.module";

import { GamesController } from "./games.controller";
import { GamesService } from "./games.service";

import { ProcessedCommandService } from "./engine/processed-command.service";
import { EngineCommandService } from "./engine/engine-command.service";
import { MatchCreationService } from "./engine/match-creation.service";
import { StartMatchService } from "./engine/start-match.service";
import { StartRoundService } from "./engine/start-round.service";
import { CompleteRoundService } from "./engine/complete-round.service";
import { SkipRoundService } from "./engine/skip-round.service";
import { CompleteMatchService } from "./engine/complete-match.service";
import { CancelMatchService } from "./engine/cancel-match.service";
import { AbandonMatchService } from "./engine/abandon-match.service";
import { ParticipantConnectionService } from "./engine/participant-connection.service";
import { TimerService } from "./engine/timer.service";
import { RoundResultService } from "./engine/round-result.service";
import { MatchTimerLifecycleService } from "./engine/match-timer-lifecycle.service";
import { TimerSchedulerService } from "./engine/timer-scheduler.service";
import { OutboxService } from "./engine/outbox.service";
import { OutboxDispatcherService } from "./engine/outbox-dispatcher.service";
import { OutboxSchedulerService } from "./engine/outbox-scheduler.service";

import { EventProcessingService } from "./engine/event-processing.service";
import { TimerExpiredEventHandler } from "./engine/events/timer-expired-event.handler";

import {
  MATCH_EVENT_HANDLERS,
  EventHandlerRegistry,
} from "./engine/events/event-handler.registry";

import {
  GAME_MODULES,
  GameModuleRegistry,
} from "./engine/game-module.registry";

@Module({
  imports: [
    forwardRef(() => RoomsModule),
    GuestsModule,
  ],
  controllers: [GamesController],
  providers: [
    OutboxDispatcherService,
    OutboxSchedulerService,
    TimerSchedulerService,
    EventProcessingService,
    EventHandlerRegistry,
    TimerExpiredEventHandler,
    {
      provide: MATCH_EVENT_HANDLERS,
      useFactory: (handler: TimerExpiredEventHandler) => [handler],
      inject: [TimerExpiredEventHandler],
    },
    GamesService,
    ProcessedCommandService,
    EngineCommandService,
    MatchCreationService,
    StartMatchService,
    StartRoundService,
    CompleteRoundService,
    SkipRoundService,
    CompleteMatchService,
    CancelMatchService,
    AbandonMatchService,
    ParticipantConnectionService,
    TimerService,
    RoundResultService,
    MatchTimerLifecycleService,
    OutboxService,
    {
      provide: GAME_MODULES,
      useValue: [],
    },
    GameModuleRegistry,
  ],
  exports: [
    OutboxDispatcherService,
    GamesService,
    ProcessedCommandService,
    EngineCommandService,
    GameModuleRegistry,
    MatchCreationService,
    StartMatchService,
    StartRoundService,
    CompleteRoundService,
    SkipRoundService,
    CompleteMatchService,
    CancelMatchService,
    AbandonMatchService,
    ParticipantConnectionService,
    TimerService,
    MatchTimerLifecycleService,
    TimerSchedulerService,
    OutboxService,
    EventProcessingService,
    EventHandlerRegistry,
  ],
})
export class GamesModule {}
