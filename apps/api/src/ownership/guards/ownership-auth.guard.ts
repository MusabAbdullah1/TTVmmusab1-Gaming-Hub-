import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,

} from "@nestjs/common";
import { Request } from "express";
import { ApiMessageException } from "../../common/i18n/api-message.exception";
import { PrismaService } from "../../database/prisma.service";

interface OwnershipRequest extends Request {
  user?: { id?: string };
  platformOwner?: {
    id: string;
    userId: string;
    type: string;
    status: string;
  };
}

@Injectable()
export class OwnershipAuthGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<OwnershipRequest>();
    const userId = request.user?.id;

    if (!userId) {
      throw new ApiMessageException("AUTHENTICATED_USER_NOT_FOUND", HttpStatus.UNAUTHORIZED);
    }

    const membership = await this.prisma.platformOwner.findFirst({
      where: {
        userId,
        status: "ACTIVE",
      },
      select: {
        id: true,
        userId: true,
        type: true,
        status: true,
      },
    });

    if (!membership) {
      throw new ApiMessageException("PLATFORM_OWNER_MEMBERSHIP_REQUIRED", HttpStatus.FORBIDDEN);
    }

    request.platformOwner = membership;

    return true;
  }
}