import "reflect-metadata";
import * as dotenv from "dotenv";
import * as path from "path";
import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module";
import { ApiValidationException } from "./common/i18n/api-validation.exception";
import { ApiValidationExceptionFilter } from "./common/i18n/api-validation-exception.filter";
import { ApiMessageExceptionFilter } from "./common/i18n/api-message-exception.filter";
import { ApiResponseI18nInterceptor } from "./common/i18n/api-response-i18n.interceptor";

dotenv.config({
  path: path.resolve(process.cwd(), "../../.env"),
});

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(
    AppModule,
  );

  app.useStaticAssets(path.resolve(process.cwd(), "uploads"), {
    prefix: "/uploads/",
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) => new ApiValidationException(errors),
    }),
  );

  app.useGlobalFilters(new ApiValidationExceptionFilter(), new ApiMessageExceptionFilter());

  app.useGlobalInterceptors(new ApiResponseI18nInterceptor());

  app.enableShutdownHooks();

  app.enableCors({
    origin: (origin, callback) => {
      const allowedOrigins = [
        process.env.WEB_ORIGIN,
        "http://localhost:3000",
        "http://localhost:3001",
      ].filter(Boolean);

      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Origin not allowed by CORS"));
      }
    },
    credentials: true,
  });

  await app.listen(Number(process.env.API_PORT ?? 4000));
}

bootstrap();

