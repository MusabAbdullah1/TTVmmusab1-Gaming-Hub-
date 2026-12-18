import {
  Body,
  Controller,
  HttpStatus,
  Get,
  Post,
  Req,
} from "@nestjs/common";
import { Request } from "express";
import { ApiMessageException } from "../../common/i18n/api-message.exception";
import { OwnershipRoute } from "../decorators/ownership-route.decorator";
import { AppointOwnerDto } from "../dto/appoint-owner.dto";
import { RemoveOwnerDto } from "../dto/remove-owner.dto";
import { OwnerStatusChangeDto } from "../dto/owner-status-change.dto";
import { AssignBackupOwnerDto } from "../dto/assign-backup-owner.dto";
import { RequestOwnershipTransferDto } from "../dto/request-ownership-transfer.dto";
import { CancelOwnershipTransferDto } from "../dto/cancel-ownership-transfer.dto";
import { OwnershipService } from "../services/ownership.service";

interface OwnershipHttpRequest extends Request {
  user?: { id?: string };
}

@Controller("admin/ownership")
@OwnershipRoute()
export class OwnershipController {
  constructor(private readonly ownershipService: OwnershipService) {}

  @Get("status")
  getOwnershipStatus() {
    return this.ownershipService.getOwnershipStatus();
  }

  @Post("owners")
  appointOwner(
    @Req() request: OwnershipHttpRequest,
    @Body() dto: AppointOwnerDto,
  ) {
    const actorUserId = request.user?.id;

    if (!actorUserId) {
      throw new ApiMessageException("AUTHENTICATED_USER_NOT_FOUND", HttpStatus.FORBIDDEN);
    }

    return this.ownershipService.appointOwner(
      actorUserId,
      dto,
      request.ip,
      request.get("user-agent"),
    );
  }

  @Post("owners/remove")
  removeOwner(
    @Req() request: OwnershipHttpRequest,
    @Body() dto: RemoveOwnerDto,
  ) {
    const actorUserId = request.user?.id;

    if (!actorUserId) {
      throw new ApiMessageException("AUTHENTICATED_USER_NOT_FOUND", HttpStatus.FORBIDDEN);
    }

    return this.ownershipService.removeOwner(
      actorUserId,
      dto,
      request.ip,
      request.get("user-agent"),
    );
  }
  @Post("owners/suspend")
  suspendOwner(
    @Req() request: OwnershipHttpRequest,
    @Body() dto: OwnerStatusChangeDto,
  ) {
    const actorUserId = request.user?.id;
    if (!actorUserId) {
      throw new ApiMessageException("AUTHENTICATED_USER_NOT_FOUND", HttpStatus.FORBIDDEN);
    }

    return this.ownershipService.suspendOwner(
      actorUserId,
      dto,
      request.ip,
      request.get("user-agent"),
    );
  }

  @Post("owners/restore")
  restoreOwner(
    @Req() request: OwnershipHttpRequest,
    @Body() dto: OwnerStatusChangeDto,
  ) {
    const actorUserId = request.user?.id;
    if (!actorUserId) {
      throw new ApiMessageException("AUTHENTICATED_USER_NOT_FOUND", HttpStatus.FORBIDDEN);
    }

    return this.ownershipService.restoreOwner(
      actorUserId,
      dto,
      request.ip,
      request.get("user-agent"),
    );
  }

  @Post("backup-owner")
  assignBackupOwner(
    @Req() request: OwnershipHttpRequest,
    @Body() dto: AssignBackupOwnerDto,
  ) {
    const actorUserId = request.user?.id;

    if (!actorUserId) {
      throw new ApiMessageException("AUTHENTICATED_USER_NOT_FOUND", HttpStatus.FORBIDDEN);
    }

    return this.ownershipService.assignBackupOwner(
      actorUserId,
      dto,
      request.ip,
      request.get("user-agent"),
    );
  }
  @Post("transfers")
  async requestOwnershipTransfer(
    @Body() dto: RequestOwnershipTransferDto,
    @Req() request: OwnershipHttpRequest,
  ): Promise<unknown> {
    if (!request.user?.id) {
      throw new ApiMessageException("AUTHENTICATED_USER_NOT_FOUND", HttpStatus.FORBIDDEN);
    }

    return this.ownershipService.requestOwnershipTransfer(
      request.user.id,
      dto,
      request.ip,
      request.get("user-agent"),
    );
  }
  @Post("transfers/cancel")
  cancelOwnershipTransfer(
    @Body() dto: CancelOwnershipTransferDto,
    @Req() request: OwnershipHttpRequest,
  ): Promise<unknown> {
    if (!request.user?.id) {
      throw new ApiMessageException("AUTHENTICATED_USER_NOT_FOUND", HttpStatus.FORBIDDEN);
    }

    return this.ownershipService.cancelOwnershipTransfer(
      request.user.id,
      dto,
      request.ip,
      request.get("user-agent"),
    );
  }
}