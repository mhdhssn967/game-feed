import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/auth.decorator';
import { GamesService } from './games.service';

@Controller('api/games')
export class GamesController {
  constructor(private readonly gamesService: GamesService) {}

  @Get()
  listGames() {
    return this.gamesService.listGames();
  }

  @Post()
  @UseGuards(AuthGuard)
  createGame(
    @CurrentUser() user: any,
    @Body() body: { title?: string; url?: string; link?: string; thumbnail?: string | null },
  ) {
    return this.gamesService.createGame(user, body);
  }

  @Patch(':id')
  @UseGuards(AuthGuard)
  updateGame(
    @Param('id') id: string,
    @CurrentUser() user: any,
    @Body() body: { title?: string; thumbnail?: string | null },
  ) {
    return this.gamesService.updateGame(id, user, body);
  }

  @Delete(':id')
  @UseGuards(AuthGuard)
  deleteGame(@Param('id') id: string, @CurrentUser() user: any) {
    return this.gamesService.deleteGame(id, user);
  }
}
