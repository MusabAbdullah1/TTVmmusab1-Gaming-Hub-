import { Module } from "@nestjs/common";
import { HealthController } from "./health.controller";
import { GameGateway } from "./game.gateway";

@Module({ controllers: [HealthController], providers: [GameGateway] })
export class AppModule {}
