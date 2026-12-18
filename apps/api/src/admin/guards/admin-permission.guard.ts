import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  HttpStatus,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { ApiMessageException } from "../../common/i18n/api-message.exception";
import { Request } from "express";
import { PermissionsService } from "../../permissions/permissions.service";
import { REQUIRED_PERMISSIONS_KEY } from "../decorators/require-permissions.decorator";
import { OWNERSHIP_ROUTE_KEY } from "../../ownership/decorators/ownership-route.decorator";

@Injectable()
export class AdminPermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly permissionsService: PermissionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & {
      user?: { id?: string };
    }>();

    const requestPath = (request.originalUrl ?? request.url).split("?")[0];

    if (!/^\/admin(?:\/|$)/.test(requestPath)) {
      return true;
    }

    const isOwnershipRoute = this.reflector.getAllAndOverride<boolean>(
      OWNERSHIP_ROUTE_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (isOwnershipRoute) {
      return true;
    }

    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      REQUIRED_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermissions?.length) {
      throw new ApiMessageException("ADMIN_ROUTE_PERMISSIONS_NOT_CONFIGURED", HttpStatus.FORBIDDEN);
    }

    const userId = request.user?.id;

    if (!userId) {
      throw new ApiMessageException("AUTHENTICATED_USER_NOT_FOUND", HttpStatus.FORBIDDEN);
    }

    const userPermissions =
      await this.permissionsService.findUserPermissions(userId);

    const hasAllPermissions = requiredPermissions.every((permission) =>
      userPermissions.includes(permission),
    );

    if (!hasAllPermissions) {
      throw new ApiMessageException("INSUFFICIENT_PERMISSIONS", HttpStatus.FORBIDDEN);
    }

    return true;
  }
}