
import { Module } from "@nestjs/common";

import { MailModule } from "../mail/mail.module";
import { AuthController } from "./auth.controller";
import { OAuthController } from "./oauth.controller";
import { AuthService } from "./auth.service";
import { OAuthService } from "./oauth.service";

@Module({
  imports: [MailModule],
  controllers: [
    AuthController,
    OAuthController,
  ],
  providers: [
    AuthService,
    OAuthService,
  ],
  exports: [
    AuthService,
    OAuthService,
  ],
})
export class AuthModule {}
