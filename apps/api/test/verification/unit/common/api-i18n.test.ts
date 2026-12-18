import * as assert from "node:assert/strict";
import { test } from "node:test";
import {
  resolveApiLocale,
  translateValidationErrors,
} from "../../../../src/common/i18n/api-i18n";
import type { ValidationError } from "class-validator";

test("defaults to Arabic when Accept-Language is missing", () => {
  assert.equal(resolveApiLocale(undefined), "ar");
});

test("resolves Arabic and English locale variants", () => {
  assert.equal(resolveApiLocale("ar-SA, en;q=0.8"), "ar");
  assert.equal(resolveApiLocale("en-US,en;q=0.9"), "en");
});

test("falls back to English for unsupported languages", () => {
  assert.equal(resolveApiLocale("fr-FR"), "en");
});

test("uses the first supported language in the preference list", () => {
  assert.equal(resolveApiLocale("fr-FR, en-US;q=0.9"), "en");
});

test("translates standard validation constraints into Arabic", () => {
  const errors: ValidationError[] = [
    {
      property: "email",
      constraints: { isEmail: "must be an email" },
    },
  ];

  assert.deepEqual(
    translateValidationErrors(errors, "ar"),
    ["\u064a\u0631\u062c\u0649 \u0625\u062f\u062e\u0627\u0644 \u0628\u0631\u064a\u062f \u0625\u0644\u0643\u062a\u0631\u0648\u0646\u064a \u0635\u062d\u064a\u062d"],
  );
});

test("translates standard validation constraints into English", () => {
  const errors: ValidationError[] = [
    {
      property: "email",
      constraints: { isEmail: "must be an email" },
    },
  ];

  assert.deepEqual(
    translateValidationErrors(errors, "en"),
    ["Must be a valid email address"],
  );
});

test("translates nested validation errors", () => {
  const errors: ValidationError[] = [
    {
      property: "profile",
      children: [
        {
          property: "username",
          constraints: { isString: "must be a string" },
        },
      ],
    },
  ];

  assert.deepEqual(
    translateValidationErrors(errors, "ar"),
    ["\u064a\u062c\u0628 \u0623\u0646 \u062a\u0643\u0648\u0646 \u0627\u0644\u0642\u064a\u0645\u0629 \u0646\u0635\u064b\u0627"],
  );
});

test("returns a fallback message when no constraints exist", () => {
  assert.deepEqual(
    translateValidationErrors([], "ar"),
    ["\u0642\u064a\u0645\u0629 \u063a\u064a\u0631 \u0635\u0627\u0644\u062d\u0629"],
  );
});
