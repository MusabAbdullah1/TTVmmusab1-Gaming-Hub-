import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from "@nestjs/common";
import type { Request, Response } from "express";
import {
  resolveApiLocale,
  translateApiMessage,
} from "./api-i18n";
import { ApiMessageException } from "./api-message.exception";

@Catch(ApiMessageException)
export class ApiMessageExceptionFilter
  implements ExceptionFilter<ApiMessageException>
{
  catch(exception: ApiMessageException, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<Request>();
    const response = context.getResponse<Response>();
    const status = exception.getStatus();
    const locale = resolveApiLocale(request.headers["accept-language"]);

    const errorMessages: Record<number, string> = {
      [HttpStatus.BAD_REQUEST]: "Bad Request",
      [HttpStatus.UNAUTHORIZED]: "Unauthorized",
      [HttpStatus.FORBIDDEN]: "Forbidden",
      [HttpStatus.NOT_FOUND]: "Not Found",
      [HttpStatus.METHOD_NOT_ALLOWED]: "Method Not Allowed",
      [HttpStatus.REQUEST_TIMEOUT]: "Request Timeout",
      [HttpStatus.CONFLICT]: "Conflict",
      [HttpStatus.GONE]: "Gone",
      [HttpStatus.PAYLOAD_TOO_LARGE]: "Payload Too Large",
      [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: "Unsupported Media Type",
      [HttpStatus.UNPROCESSABLE_ENTITY]: "Unprocessable Entity",
      [HttpStatus.TOO_MANY_REQUESTS]: "Too Many Requests",
      [HttpStatus.INTERNAL_SERVER_ERROR]: "Internal Server Error",
      [HttpStatus.NOT_IMPLEMENTED]: "Not Implemented",
      [HttpStatus.BAD_GATEWAY]: "Bad Gateway",
      [HttpStatus.SERVICE_UNAVAILABLE]: "Service Unavailable",
      [HttpStatus.GATEWAY_TIMEOUT]: "Gateway Timeout",
    };

    const error = errorMessages[status] ?? "Error";

    response.status(status).json({
      statusCode: status,
      message: translateApiMessage(exception.messageKey, locale),
      ...(exception.code ? { code: exception.code } : {}),
      error,
    });
  }
}
