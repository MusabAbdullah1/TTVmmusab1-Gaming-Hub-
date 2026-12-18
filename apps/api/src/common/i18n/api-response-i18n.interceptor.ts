import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { Observable, map } from "rxjs";
import {
  isApiMessageKey,
  resolveApiLocale,
  translateApiMessage,
} from "./api-i18n";

@Injectable()
export class ApiResponseI18nInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<{
      headers: { "accept-language"?: string | string[] };
    }>();

    const locale = resolveApiLocale(request.headers["accept-language"]);

    return next.handle().pipe(
      map((response: unknown) => {
        if (
          response === null ||
          typeof response !== "object" ||
          Array.isArray(response)
        ) {
          return response;
        }

        const data = response as Record<string, unknown>;
        const message = data.message;

        if (typeof message !== "string" || !isApiMessageKey(message)) {
          return response;
        }

        return {
          ...data,
          message: translateApiMessage(message, locale),
        };
      }),
    );
  }
}