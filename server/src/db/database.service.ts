import { Injectable, OnModuleInit } from '@nestjs/common';
import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import { Pool, PoolClient } from 'pg';

export interface QueryExecutor {
  query<T = any>(sql: string, params?: any[]): Promise<T[]>;
  queryOne<T = any>(sql: string, params?: any[]): Promise<T | null>;
}

let sharedPgPool: Pool | null = null;
let sharedSqliteDb: DatabaseSync | null = null;

export function getSharedDatabaseInstance(): Pool | DatabaseSync {
  if (process.env.DATABASE_URL) {
    if (!sharedPgPool) {
      sharedPgPool = new Pool({
        connectionString: process.env.DATABASE_URL,
        max: Number(process.env.PG_POOL_MAX) || 20,
        idleTimeoutMillis: 30000,
      });
    }
    return sharedPgPool;
  }

  if (!sharedSqliteDb) {
    const dataDir = path.join(process.cwd(), 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    sharedSqliteDb = new DatabaseSync(path.join(dataDir, 'gamefaktory.db'));
  }
  return sharedSqliteDb;
}

function runSqliteQuery<T = any>(db: DatabaseSync, sql: string, params: any[] = []): T[] {
  const sqliteSql = sql.replace(/\$\d+/g, '?');
  const sqliteParams = params.map((p) => (typeof p === 'boolean' ? (p ? 1 : 0) : p));
  const stmt = db.prepare(sqliteSql);

  if (/^\s*(SELECT|WITH|PRAGMA)/i.test(sqliteSql) || /\bRETURNING\b/i.test(sqliteSql)) {
    return stmt.all(...sqliteParams) as T[];
  }
  stmt.run(...sqliteParams);
  return [];
}

@Injectable()
export class DatabaseService implements OnModuleInit, QueryExecutor {
  readonly isPostgres = Boolean(process.env.DATABASE_URL);
  private pgPool: Pool | null = null;
  private sqliteDb: DatabaseSync | null = null;

  constructor() {
    const instance = getSharedDatabaseInstance();
    if (this.isPostgres) {
      this.pgPool = instance as Pool;
    } else {
      this.sqliteDb = instance as DatabaseSync;
    }
  }

  async onModuleInit() {
    await this.initSchema();
  }

  async query<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    if (this.isPostgres && this.pgPool) {
      const result = await this.pgPool.query(sql, params);
      return result.rows as T[];
    }
    return runSqliteQuery<T>(this.sqliteDb!, sql, params);
  }

  async queryOne<T = any>(sql: string, params: any[] = []): Promise<T | null> {
    const rows = await this.query<T>(sql, params);
    return rows[0] ?? null;
  }

  /**
   * Runs a callback inside an atomic database transaction (BEGIN / COMMIT / ROLLBACK).
   */
  async withTransaction<T>(fn: (tx: QueryExecutor) => Promise<T>): Promise<T> {
    if (this.isPostgres && this.pgPool) {
      const client: PoolClient = await this.pgPool.connect();
      const tx: QueryExecutor = {
        query: async <R = any>(sql: string, params: any[] = []) => {
          const res = await client.query(sql, params);
          return res.rows as R[];
        },
        queryOne: async <R = any>(sql: string, params: any[] = []) => {
          const res = await client.query(sql, params);
          return (res.rows[0] as R) ?? null;
        },
      };
      try {
        await client.query('BEGIN');
        const result = await fn(tx);
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    }

    const db = this.sqliteDb!;
    const tx: QueryExecutor = {
      query: async <R = any>(sql: string, params: any[] = []) =>
        runSqliteQuery<R>(db, sql, params),
      queryOne: async <R = any>(sql: string, params: any[] = []) =>
        runSqliteQuery<R>(db, sql, params)[0] ?? null,
    };
    db.exec('BEGIN');
    try {
      const result = await fn(tx);
      db.exec('COMMIT');
      return result;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  private async initSchema() {
    const statements = [
      `CREATE TABLE IF NOT EXISTS games (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        url TEXT NOT NULL,
        thumbnail TEXT,
        added_by_user_id TEXT,
        added_by_name TEXT,
        likes_count INTEGER DEFAULT 0,
        comments_count INTEGER DEFAULT 0,
        is_exclusive BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS game_likes (
        game_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (game_id, user_id)
      )`,
      `CREATE TABLE IF NOT EXISTS game_comments (
        id TEXT PRIMARY KEY,
        game_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        user_name TEXT,
        user_logo TEXT,
        text TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS saved_games (
        user_id TEXT NOT NULL,
        game_id TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, game_id)
      )`,
      `CREATE TABLE IF NOT EXISTS user_follows (
        follower_id TEXT NOT NULL,
        following_id TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (follower_id, following_id)
      )`,
      `CREATE TABLE IF NOT EXISTS referrals (
        code TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        owner_name TEXT,
        uses INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
      `CREATE TABLE IF NOT EXISTS playtime_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        seconds INTEGER NOT NULL,
        coins_awarded INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )`,
      // Scalable indexes for hot feed, like, comment, and follow queries
      `CREATE INDEX IF NOT EXISTS idx_games_created_at ON games (created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_games_added_by ON games (added_by_user_id)`,
      `CREATE INDEX IF NOT EXISTS idx_game_likes_user_id ON game_likes (user_id)`,
      `CREATE INDEX IF NOT EXISTS idx_game_comments_game_created ON game_comments (game_id, created_at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_saved_games_user_id ON saved_games (user_id)`,
      `CREATE INDEX IF NOT EXISTS idx_user_follows_following ON user_follows (following_id)`,
      `CREATE INDEX IF NOT EXISTS idx_user_follows_follower ON user_follows (follower_id)`,
      `CREATE INDEX IF NOT EXISTS idx_playtime_logs_user_id ON playtime_logs (user_id, created_at DESC)`,
    ];

    for (const ddl of statements) {
      await this.query(ddl);
    }
  }
}
