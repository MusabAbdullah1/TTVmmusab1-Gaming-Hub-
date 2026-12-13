import { Module, forwardRef } from "@nestjs/common";

import { GuestsModule } from "../guests/guests.module";
import { GamesModule } from "../games/games.module";
import { PlayerIdentityModule } from "../platform/players/player-identity.module";
import { RoomsService } from "./rooms.service";
import { RoomsController } from "./rooms.controller";

@Module({
  imports: [
    GuestsModule,
    PlayerIdentityModule,
    forwardRef(() => GamesModule),
  ],
  controllers: [RoomsController],
  providers: [RoomsService],
  exports: [RoomsService],
})
export class RoomsModule {}
