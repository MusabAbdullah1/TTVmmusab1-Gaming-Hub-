import { Module } from "@nestjs/common";

import { AuthModule } from "../../auth/auth.module";
import { GuestsModule } from "../../guests/guests.module";
import { PlayerIdentityService } from "./player-identity.service";

@Module({
  imports: [AuthModule, GuestsModule],
  providers: [PlayerIdentityService],
  exports: [PlayerIdentityService],
})
export class PlayerIdentityModule {}
