import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { DatabaseModule } from './db/database.module';
import { UsersModule } from './users/users.module';
import { GamesModule } from './games/games.module';
import { SocialModule } from './social/social.module';

@Module({
  imports: [DatabaseModule, UsersModule, GamesModule, SocialModule],
  controllers: [AppController],
})
export class AppModule {}
