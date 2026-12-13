import { Controller, Get } from "@nestjs/common";

import { GamesService } from "./games.service";

@Controller("games")
export class GamesController {
  constructor(
    private readonly gamesService: GamesService,
  ) {}

  @Get()
  async getAvailableGames() {
    const games = await this.gamesService.getAvailableGames();

    return {
      success: true,
      games,
    };
  }
}
