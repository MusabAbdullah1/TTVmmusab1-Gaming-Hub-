
import { Injectable } from "@nestjs/common";
import { Prisma } from "@hub/database";

import {
  EngineCommand,
  EngineCommandContext,
  ProcessedCommandRequest,
} from "./contracts";

import { ProcessedCommandService } from "./processed-command.service";
import { createCommandPayloadHash } from "./command-hash.service";

@Injectable()
export class EngineCommandService {
  constructor(
    private readonly processedCommandService: ProcessedCommandService,
  ) {}

  async execute<TResult extends Prisma.InputJsonValue>(
    command: EngineCommand,
    context: EngineCommandContext,
    operation: (
      tx: Prisma.TransactionClient,
    ) => Promise<TResult>,
  ) {
    if (!command.commandId?.trim()) {
      throw new Error("Command ID is required.");
    }

    if (!command.type) {
      throw new Error("Command type is required.");
    }

    const payloadHash = createCommandPayloadHash(command, context);

    const request: ProcessedCommandRequest = {
      commandId: command.commandId,
      commandType: command.type,
      matchId: command.matchId ?? undefined,
      payloadHash,
    };

    return this.processedCommandService.execute(
      request,
      operation,
    );
  }
}
