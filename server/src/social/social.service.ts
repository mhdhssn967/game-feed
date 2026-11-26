import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import crypto from 'crypto';
import { DatabaseService } from '../db/database.service';

@Injectable()
export class SocialService {
  constructor(private readonly db: DatabaseService) {}

  async getGameEngagementState(gameId: string, userId: string, developerId?: string) {
    const [likedRow, savedRow, followRow] = await Promise.all([
      this.db.queryOne(
        'SELECT 1 AS ok FROM game_likes WHERE game_id = $1 AND user_id = $2',
        [gameId, userId],
      ),
      this.db.queryOne(
        'SELECT 1 AS ok FROM saved_games WHERE game_id = $1 AND user_id = $2',
        [gameId, userId],
      ),
      developerId && developerId !== userId
        ? this.db.queryOne(
            'SELECT 1 AS ok FROM user_follows WHERE follower_id = $1 AND following_id = $2',
            [userId, developerId],
          )
        : Promise.resolve(null),
    ]);

    return {
      liked: Boolean(likedRow),
      saved: Boolean(savedRow),
      isFollowing: Boolean(followRow),
    };
  }

  async toggleLike(gameId: string, userId: string) {
    return this.db.withTransaction(async (tx) => {
      const game = await tx.queryOne<{ id: string; likes_count: number }>(
        'SELECT id, likes_count FROM games WHERE id = $1',
        [gameId],
      );
      if (!game) throw new NotFoundException('Game not found');

      const existing = await tx.queryOne(
        'SELECT 1 AS ok FROM game_likes WHERE game_id = $1 AND user_id = $2',
        [gameId, userId],
      );

      let liked = false;
      let delta = 0;

      if (existing) {
        await tx.query(
          'DELETE FROM game_likes WHERE game_id = $1 AND user_id = $2',
          [gameId, userId],
        );
        liked = false;
        delta = -1;
      } else {
        await tx.query(
          'INSERT INTO game_likes (game_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [gameId, userId],
        );
        liked = true;
        delta = 1;
      }

      const nextCount = Math.max(0, Number(game.likes_count || 0) + delta);
      await tx.query('UPDATE games SET likes_count = $1 WHERE id = $2', [
        nextCount,
        gameId,
      ]);

      return { liked, likesCount: nextCount };
    });
  }

  async toggleSave(gameId: string, userId: string) {
    const existing = await this.db.queryOne(
      'SELECT 1 AS ok FROM saved_games WHERE game_id = $1 AND user_id = $2',
      [gameId, userId],
    );

    if (existing) {
      await this.db.query(
        'DELETE FROM saved_games WHERE game_id = $1 AND user_id = $2',
        [gameId, userId],
      );
      return { saved: false };
    }

    await this.db.query(
      'INSERT INTO saved_games (user_id, game_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [userId, gameId],
    );
    return { saved: true };
  }

  async listComments(gameId: string, limit = 30, offset = 0) {
    const safeLimit = Math.min(Math.max(1, limit), 100);
    const safeOffset = Math.max(0, offset);

    const rows = await this.db.query(
      `SELECT
         c.id,
         c.game_id AS "gameId",
         c.user_id AS "userId",
         COALESCE(u.name, c.user_name, 'Anonymous') AS "userName",
         COALESCE(u.image, c.user_logo) AS "userLogo",
         c.text,
         c.created_at AS "createdAt"
       FROM game_comments c
       LEFT JOIN "user" u ON u.id = c.user_id
       WHERE c.game_id = $1
       ORDER BY c.created_at DESC
       LIMIT $2 OFFSET $3`,
      [gameId, safeLimit + 1, safeOffset],
    );

    const hasMore = rows.length > safeLimit;
    const comments = hasMore ? rows.slice(0, safeLimit) : rows;
    return { comments, hasMore, nextOffset: safeOffset + comments.length };
  }

  async addComment(gameId: string, user: any, rawText?: string) {
    const text = rawText?.trim();
    if (!text) throw new BadRequestException('Comment text is required.');
    if (text.length > 500) {
      throw new BadRequestException('Comment must be 500 characters or fewer.');
    }

    return this.db.withTransaction(async (tx) => {
      const game = await tx.queryOne<{ id: string; comments_count: number }>(
        'SELECT id, comments_count FROM games WHERE id = $1',
        [gameId],
      );
      if (!game) throw new NotFoundException('Game not found');

      const id = crypto.randomUUID();
      const userName = user.name || 'Anonymous';
      const userLogo = user.image || null;

      await tx.query(
        `INSERT INTO game_comments (id, game_id, user_id, user_name, user_logo, text)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [id, gameId, user.id, userName, userLogo, text],
      );

      const nextCount = Number(game.comments_count || 0) + 1;
      await tx.query('UPDATE games SET comments_count = $1 WHERE id = $2', [
        nextCount,
        gameId,
      ]);

      return {
        comment: {
          id,
          gameId,
          userId: user.id,
          userName,
          userLogo,
          text,
          createdAt: new Date().toISOString(),
        },
        commentsCount: nextCount,
      };
    });
  }

  async deleteComment(gameId: string, commentId: string, userId: string) {
    return this.db.withTransaction(async (tx) => {
      const existing = await tx.queryOne<{ id: string; userId: string }>(
        'SELECT id, user_id AS "userId" FROM game_comments WHERE id = $1 AND game_id = $2',
        [commentId, gameId],
      );
      if (!existing) throw new NotFoundException('Comment not found');
      if (existing.userId !== userId) {
        throw new ForbiddenException('You can only delete your own comments');
      }

      await tx.query('DELETE FROM game_comments WHERE id = $1', [commentId]);

      const game = await tx.queryOne<{ comments_count: number }>(
        'SELECT comments_count FROM games WHERE id = $1',
        [gameId],
      );
      const nextCount = Math.max(0, Number(game?.comments_count || 0) - 1);
      await tx.query('UPDATE games SET comments_count = $1 WHERE id = $2', [
        nextCount,
        gameId,
      ]);

      return { ok: true, commentsCount: nextCount };
    });
  }

  async toggleFollow(followerId: string, followingId: string) {
    if (!followingId) throw new BadRequestException('Target user ID required');
    if (followerId === followingId) {
      return { isFollowing: false, followersCount: 0 };
    }

    return this.db.withTransaction(async (tx) => {
      const existing = await tx.queryOne(
        'SELECT 1 AS ok FROM user_follows WHERE follower_id = $1 AND following_id = $2',
        [followerId, followingId],
      );

      let isFollowing = false;
      if (existing) {
        await tx.query(
          'DELETE FROM user_follows WHERE follower_id = $1 AND following_id = $2',
          [followerId, followingId],
        );
        isFollowing = false;
      } else {
        await tx.query(
          'INSERT INTO user_follows (follower_id, following_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [followerId, followingId],
        );
        isFollowing = true;
      }

      const countRow = await tx.queryOne<{ count: string | number }>(
        'SELECT COUNT(*) AS count FROM user_follows WHERE following_id = $1',
        [followingId],
      );

      return {
        isFollowing,
        followersCount: Number(countRow?.count || 0),
      };
    });
  }
}
