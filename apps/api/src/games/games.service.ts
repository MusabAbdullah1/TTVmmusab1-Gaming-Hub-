import { Injectable } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { GameModuleRegistry } from "./engine/game-module.registry";

@Injectable()
export class GamesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly moduleRegistry: GameModuleRegistry,
  ) {}

  async getAvailableGames() {
    const games = await this.prisma.game.findMany({
      where: {
        enabled: true,
        currentVersionId: {
          not: null,
        },
        currentVersion: {
          is: {
            publishedAt: {
              not: null,
            },
          },
        },
      },
      select: {
        id: true,
        key: true,
        name: true,
        description: true,
        imageUrl: true,
        category: true,
        isFeatured: true,
        sortOrder: true,
        currentVersion: {
          select: {
            version: true,
            configVersion: true,
          },
        },
      },
      orderBy: [
        { sortOrder: "asc" },
        { name: "asc" },
      ],
    });

    return games
      .filter((game) => {
        const version = game.currentVersion;

        if (!version) {
          return false;
        }

        return this.moduleRegistry
          .getVersions(game.key)
          .some(
            (module) =>
              module.manifest.version === version.version &&
              module.manifest.configVersion ===
                version.configVersion &&
              module.manifest.key === game.key,
          );
      })
      .map((game) => ({
        id: game.id,
        key: game.key,
        name: game.name,
        description: game.description,
        imageUrl: game.imageUrl,
        category: game.category,
        isFeatured: game.isFeatured,
        version: game.currentVersion!.version,
      }));
  }
}
