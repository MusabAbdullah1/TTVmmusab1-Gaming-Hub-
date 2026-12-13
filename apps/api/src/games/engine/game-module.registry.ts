import {
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import {
  GameModule,
  GameModuleManifest,
} from "./contracts";

export const GAME_MODULES = Symbol("GAME_MODULES");

@Injectable()
export class GameModuleRegistry {
  private readonly modules = new Map<
    string,
    Map<string, GameModule>
  >();

  constructor(
    @Inject(GAME_MODULES)
    modules: readonly GameModule[],
  ) {
    for (const module of modules) {
      const { key, version } = module.manifest;

      if (!key?.trim() || !version?.trim()) {
        throw new Error(
          "Game module must define a valid key and version.",
        );
      }

      let versions = this.modules.get(key);

      if (!versions) {
        versions = new Map<string, GameModule>();
        this.modules.set(key, versions);
      }

      if (versions.has(version)) {
        throw new Error(
          `Duplicate game module registration: ${key}@${version}`,
        );
      }

      versions.set(version, module);
    }
  }

  get(gameKey: string, version: string): GameModule {
    const module = this.modules.get(gameKey)?.get(version);

    if (!module) {
      throw new NotFoundException(
        `Game module ${gameKey}@${version} is not registered.`,
      );
    }

    return module;
  }

  getVersions(gameKey: string): readonly GameModule[] {
    return Array.from(
      this.modules.get(gameKey)?.values() ?? [],
    );
  }

  getManifests(): readonly GameModuleManifest[] {
    return Array.from(this.modules.values()).flatMap(
      (versions) =>
        Array.from(versions.values()).map(
          (module) => module.manifest,
        ),
    );
  }
}