
import { createHash } from "node:crypto";

import {
  EngineCommand,
  EngineCommandContext,
} from "./contracts";

function canonicalize(value: unknown): unknown {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new TypeError("Command payload contains an invalid number.");
    }

    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => canonicalize(item));
  }

  if (typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);

    if (prototype !== Object.prototype && prototype !== null) {
      throw new TypeError(
        "Command payload must contain only plain JSON objects.",
      );
    }

    const record = value as Record<string, unknown>;
    const result: Record<string, unknown> = {};

    for (const key of Object.keys(record).sort()) {
      const item = record[key];

      if (item === undefined) {
        throw new TypeError(
          "Command payload cannot contain undefined values.",
        );
      }

      result[key] = canonicalize(item);
    }

    return result;
  }

  throw new TypeError("Command payload is not valid JSON data.");
}

export function createCommandPayloadHash(
  command: EngineCommand,
  context: EngineCommandContext,
): string {
  const canonicalPayload = canonicalize({
    commandType: command.type,
    matchId: command.matchId,
    payload: command.payload,
    actorUserId: context.actorUserId,
    actorGuestId: context.actorGuestId,
    isSystemCommand: context.isSystemCommand,
  });

  return createHash("sha256")
    .update(JSON.stringify(canonicalPayload), "utf8")
    .digest("hex");
}
