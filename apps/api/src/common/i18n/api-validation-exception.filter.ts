import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { resolveApiLocale, translateValidationErrors } from "./api-i18n";
import { ApiValidationException } from "./api-validation.exception";

@Catch(ApiValidationException)
export class ApiValidationExceptionFilter
  implements ExceptionFilter<ApiValidationException>
{
  catch(exception: ApiValidationException, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<Request>();
    const response = context.getResponse<Response>();
    const locale = resolveApiLocale(request.headers["accept-language"]);

    response.status(HttpStatus.BAD_REQUEST).json({
      statusCode: HttpStatus.BAD_REQUEST,
      message: translateValidationErrors(exception.validationErrors, locale),
      error: "Bad Request",
    });
  }
}
