
import { Module } from "@nestjs/common";
import { ScheduleModule } from "@nestjs/schedule";

import { HealthController } from "./health.controller";
import { PrismaModule } from "./database/prisma.module";
import { UsersModule } from "./users/users.module";
import { GuestsModule } from "./guests/guests.module";
import { RoomsModule } from "./rooms/rooms.module";
import { GamesModule } from "./games/games.module";
import { PermissionsModule } from "./permissions/permissions.module";
import { RolesModule } from "./roles/roles.module";
import { AuthModule } from "./auth/auth.module";

@Module({
  imports: [
    ScheduleModule.forRoot(),
    PrismaModule,
    UsersModule,
    GuestsModule,
    RoomsModule,
    GamesModule,
    PermissionsModule,
    RolesModule,
    AuthModule,
  ],
  controllers: [HealthController],
  providers: [],
})
export class AppModule {}
