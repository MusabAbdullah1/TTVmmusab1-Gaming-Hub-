import * as assert from "node:assert/strict";
import { test } from "node:test";
import type { ArgumentsHost } from "@nestjs/common";
import type { Request, Response } from "express";
import { ApiValidationException } from "../../../../src/common/i18n/api-validation.exception";
import { ApiValidationExceptionFilter } from "../../../../src/common/i18n/api-validation-exception.filter";

function runFilter(acceptLanguage?: string) {
  let statusCode = 0;
  let responseBody: unknown;

  const request = {
    headers: { "accept-language": acceptLanguage },
  } as unknown as Request;

  const response = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(body: unknown) {
      responseBody = body;
      return this;
    },
  } as unknown as Response;

  const host = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;

  const exception = new ApiValidationException([
    {
      property: "email",
      constraints: { isEmail: "must be an email" },
    },
  ]);

  new ApiValidationExceptionFilter().catch(exception, host);

  return { statusCode, responseBody };
}

test("validation filter returns Arabic messages by default", () => {
  const result = runFilter();

  assert.equal(result.statusCode, 400);
  assert.deepEqual(result.responseBody, {
    statusCode: 400,
    message: ["\u064a\u0631\u062c\u0649 \u0625\u062f\u062e\u0627\u0644 \u0628\u0631\u064a\u062f \u0625\u0644\u0643\u062a\u0631\u0648\u0646\u064a \u0635\u062d\u064a\u062d"],
    error: "Bad Request",
  });
});

test("validation filter returns English messages when requested", () => {
  const result = runFilter("en-US,en;q=0.9");

  assert.equal(result.statusCode, 400);
  assert.deepEqual(result.responseBody, {
    statusCode: 400,
    message: ["Must be a valid email address"],
    error: "Bad Request",
  });
});
