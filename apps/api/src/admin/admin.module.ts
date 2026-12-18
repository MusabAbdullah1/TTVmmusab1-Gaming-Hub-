import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { AuthModule } from "../auth/auth.module";
import { PermissionsModule } from "../permissions/permissions.module";
import { AdminController } from "./controllers/admin.controller";
import { AdminAuthGuard } from "./guards/admin-auth.guard";
import { AdminPermissionGuard } from "./guards/admin-permission.guard";

@Module({
  imports: [AuthModule, PermissionsModule],
  controllers: [AdminController],
  providers: [
    AdminAuthGuard,
    AdminPermissionGuard,
    {
      provide: APP_GUARD,
      useExisting: AdminAuthGuard,
    },
    {
      provide: APP_GUARD,
      useExisting: AdminPermissionGuard,
    },
  ],
  exports: [AdminAuthGuard, AdminPermissionGuard],
})
export class AdminModule {}
