import { Controller, Get } from "@nestjs/common";
import { AdminRoute } from "../decorators/admin-route.decorator";

@Controller("admin")
export class AdminController {
  @Get("security/check")
  @AdminRoute("platform.manage")
  checkSecurity() {
    return {
      status: "ok",
      message: "ADMIN_ACCESS_VERIFIED",
    };
  }
}
