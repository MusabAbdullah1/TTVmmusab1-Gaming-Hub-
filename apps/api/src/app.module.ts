
import { Module } from "@nestjs/common";
import { HealthController } from "./health.controller";
import { GameGateway } from "./game.gateway";
import { PrismaModule } from "./database/prisma.module";
import { UsersModule } from "./users/users.module";
import { GuestsModule } from "./guests/guests.module";

@Module({
  imports: [PrismaModule, UsersModule, GuestsModule],
  controllers: [HealthController],
  providers: [GameGateway],
})
export class AppModule {}
