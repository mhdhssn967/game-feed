import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/auth.decorator';
import { SocialService } from './social.service';

@Controller('api')
export class SocialController {
  constructor(private readonly socialService: SocialService) {}

  @Get('games/:id/state')
  @UseGuards(AuthGuard)
  getGameState(
    @Param('id') gameId: string,
    @Query('developerId') developerId: string | undefined,
    @CurrentUser() user: any,
  ) {
    return this.socialService.getGameEngagementState(gameId, user.id, developerId);
  }

  @Post('games/:id/like')
  @UseGuards(AuthGuard)
  toggleLike(@Param('id') gameId: string, @CurrentUser() user: any) {
    return this.socialService.toggleLike(gameId, user.id);
  }

  @Post('games/:id/save')
  @UseGuards(AuthGuard)
  toggleSave(@Param('id') gameId: string, @CurrentUser() user: any) {
    return this.socialService.toggleSave(gameId, user.id);
  }

  @Get('games/:id/comments')
  getComments(
    @Param('id') gameId: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.socialService.listComments(
      gameId,
      limit ? Number(limit) : 30,
      offset ? Number(offset) : 0,
    );
  }

  @Post('games/:id/comments')
  @UseGuards(AuthGuard)
  addComment(
    @Param('id') gameId: string,
    @CurrentUser() user: any,
    @Body() body: { text?: string },
  ) {
    return this.socialService.addComment(gameId, user, body.text);
  }

  @Delete('games/:id/comments/:commentId')
  @UseGuards(AuthGuard)
  deleteComment(
    @Param('id') gameId: string,
    @Param('commentId') commentId: string,
    @CurrentUser() user: any,
  ) {
    return this.socialService.deleteComment(gameId, commentId, user.id);
  }

  @Post('users/:id/follow')
  @UseGuards(AuthGuard)
  toggleFollow(@Param('id') targetUserId: string, @CurrentUser() user: any) {
    return this.socialService.toggleFollow(user.id, targetUserId);
  }
}
