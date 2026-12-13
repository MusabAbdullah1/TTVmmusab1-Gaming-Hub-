
import { Module } from "@nestjs/common";
import { RolesService } from "./roles.service";
import { PermissionsModule } from "../permissions/permissions.module";

@Module({
  imports: [PermissionsModule],
  providers: [RolesService],
  exports: [RolesService],
})
export class RolesModule {}
