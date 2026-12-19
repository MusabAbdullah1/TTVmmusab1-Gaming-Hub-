import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { MailModule } from "../mail/mail.module";
import { OwnershipController } from "./controllers/ownership.controller";
import { OwnershipAuthGuard } from "./guards/ownership-auth.guard";
import { OwnershipService } from "./services/ownership.service";
import { OwnershipSchedulerService } from "./services/ownership-scheduler.service";

@Module({
  imports: [AuthModule, MailModule],
  controllers: [OwnershipController],
  providers: [OwnershipAuthGuard, OwnershipService, OwnershipSchedulerService],
  exports: [OwnershipAuthGuard, OwnershipService],
})
export class OwnershipModule {}

