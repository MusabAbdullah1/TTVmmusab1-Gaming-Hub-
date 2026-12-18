import { HttpException, HttpStatus } from "@nestjs/common";
import type { ApiMessageKey } from "./api-i18n";

export class ApiMessageException extends HttpException {
  constructor(
    public readonly messageKey: ApiMessageKey,
    status: HttpStatus,
    public readonly code?: string,
  ) {
    super({ message: messageKey, ...(code ? { code } : {}) }, status);
  }
}
