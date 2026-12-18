import { RequirePermissions } from "./require-permissions.decorator";

export const AdminRoute = (...permissions: string[]) =>
  RequirePermissions(...permissions);
