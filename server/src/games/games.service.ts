import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import crypto from 'crypto';
import { DatabaseService } from '../db/database.service';

@Injectable()
export class GamesService {
  constructor(private readonly db: DatabaseService) {}

  async listGames() {
    const rows = await this.db.query(
      `SELECT
         g.id,
         g.title,
         g.url,
         g.thumbnail,
         g.added_by_user_id AS "addedByUserId",
         COALESCE(u.name, g.added_by_name, 'Unknown User') AS "addedByName",
         g.likes_count AS "likesCount",
         g.comments_count AS "commentsCount",
         g.is_exclusive AS "isExclusive",
         g.created_at AS "createdAt",
         u.image AS "developerLogo"
       FROM games g
       LEFT JOIN "user" u ON u.id = g.added_by_user_id
       ORDER BY g.created_at DESC`,
    );

    const games = rows.map((r) => ({
      id: r.id,
      title: r.title || 'Untitled Game',
      url: r.url,
      link: r.url,
      thumbnail: r.thumbnail || null,
      addedByUserId: r.addedByUserId || null,
      addedByName: r.addedByName || '',
      developerLogo: r.developerLogo || null,
      likesCount: Number(r.likesCount || 0),
      commentsCount: Number(r.commentsCount || 0),
      isExclusive: Boolean(r.isExclusive),
      createdAt: r.createdAt || null,
    }));

    return { games };
  }

  async createGame(
    user: any,
    body: { title?: string; url?: string; link?: string; thumbnail?: string | null },
  ) {
    const title = body.title?.trim();
    const url = (body.url || body.link || '').trim();
    if (!title || !url) {
      throw new BadRequestException('Title and URL are required.');
    }

    const id = crypto.randomUUID();
    await this.db.query(
      `INSERT INTO games (id, title, url, thumbnail, added_by_user_id, added_by_name)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, title, url, body.thumbnail || null, user.id, user.name || 'Anonymous Player'],
    );

    return {
      game: {
        id,
        title,
        url,
        link: url,
        thumbnail: body.thumbnail || null,
        addedByUserId: user.id,
        addedByName: user.name || 'Anonymous Player',
        developerLogo: user.image || null,
        likesCount: 0,
        commentsCount: 0,
      },
    };
  }

  async updateGame(
    id: string,
    user: any,
    body: { title?: string; thumbnail?: string | null },
  ) {
    const existing = await this.db.queryOne(
      'SELECT id, added_by_user_id AS "addedByUserId", title, thumbnail FROM games WHERE id = $1',
      [id],
    );
    if (!existing) throw new NotFoundException('Game not found');
    if (existing.addedByUserId && existing.addedByUserId !== user.id) {
      throw new ForbiddenException('You can only edit your own games');
    }

    const title =
      typeof body.title === 'string' && body.title.trim()
        ? body.title.trim()
        : existing.title;
    const thumbnail = body.thumbnail !== undefined ? body.thumbnail : existing.thumbnail;

    await this.db.query('UPDATE games SET title = $1, thumbnail = $2 WHERE id = $3', [
      title,
      thumbnail,
      id,
    ]);

    return { ok: true, id, title, thumbnail };
  }

  async deleteGame(id: string, user: any) {
    return this.db.withTransaction(async (tx) => {
      const existing = await tx.queryOne(
        'SELECT id, added_by_user_id AS "addedByUserId" FROM games WHERE id = $1',
        [id],
      );
      if (!existing) throw new NotFoundException('Game not found');
      if (existing.addedByUserId && existing.addedByUserId !== user.id) {
        throw new ForbiddenException('You can only delete your own games');
      }

      await tx.query('DELETE FROM game_likes WHERE game_id = $1', [id]);
      await tx.query('DELETE FROM game_comments WHERE game_id = $1', [id]);
      await tx.query('DELETE FROM saved_games WHERE game_id = $1', [id]);
      await tx.query('DELETE FROM games WHERE id = $1', [id]);

      return { ok: true };
    });
  }
}
