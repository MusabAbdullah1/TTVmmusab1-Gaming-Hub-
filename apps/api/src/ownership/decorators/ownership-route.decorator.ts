import { applyDecorators, SetMetadata, UseGuards } from "@nestjs/common";
import { OwnershipAuthGuard } from "../guards/ownership-auth.guard";

export const OWNERSHIP_ROUTE_KEY = "ownershipRoute";

export const OwnershipRoute = () =>
  applyDecorators(
    SetMetadata(OWNERSHIP_ROUTE_KEY, true),
    UseGuards(OwnershipAuthGuard),
  );
