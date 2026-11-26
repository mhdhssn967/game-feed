/**
 * Migrates Firestore collections (users, games, likes, comments, referrals)
 * into the PostgreSQL database configured in server/.env (DATABASE_URL).
 *
 * Usage:
 *   1. Set DATABASE_URL in server/.env (e.g. postgresql://postgres:password@localhost:5432/gamefaktory)
 *   2. Place your Firebase Admin service account JSON at server/serviceAccountKey.json
 *      (or set GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json)
 *   3. Run: npm --prefix server run migrate:firestore
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('ERROR: DATABASE_URL is not set in server/.env');
    process.exit(1);
  }

  let admin;
  try {
    admin = (await import('firebase-admin')).default;
  } catch {
    console.error('ERROR: firebase-admin is not installed. Run: npm --prefix server install firebase-admin');
    process.exit(1);
  }

  const keyPath =
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    path.join(process.cwd(), 'serviceAccountKey.json');

  if (!fs.existsSync(keyPath)) {
    console.error(`ERROR: Service account key not found at ${keyPath}`);
    console.error('Download it from Firebase Console -> Project Settings -> Service Accounts -> Generate New Private Key.');
    process.exit(1);
  }

  const serviceAccount = JSON.parse(fs.readFileSync(keyPath, 'utf8'));
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
  });

  const firestore = admin.firestore();
  const pool = new Pool({ connectionString: databaseUrl });

  try {
    // Ensure tables exist
    await pool.query(`
      CREATE TABLE IF NOT EXISTS games (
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
      );
      CREATE TABLE IF NOT EXISTS game_likes (
        game_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (game_id, user_id)
      );
      CREATE TABLE IF NOT EXISTS game_comments (
        id TEXT PRIMARY KEY,
        game_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        user_name TEXT,
        user_logo TEXT,
        text TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE IF NOT EXISTS saved_games (
        user_id TEXT NOT NULL,
        game_id TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (user_id, game_id)
      );
      CREATE TABLE IF NOT EXISTS user_follows (
        follower_id TEXT NOT NULL,
        following_id TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (follower_id, following_id)
      );
      CREATE TABLE IF NOT EXISTS referrals (
        code TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        owner_name TEXT,
        uses INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 1. Migrate Users (into Better Auth "user" table + saved_games + user_follows)
    console.log('Migrating Firestore users...');
    const usersSnap = await firestore.collection('users').get();
    let userCount = 0;
    for (const docSnap of usersSnap.docs) {
      const u = docSnap.data() || {};
      const uid = docSnap.id;
      const now = new Date();

      await pool.query(
        `INSERT INTO "user" (
           id, name, email, "emailVerified", image, "createdAt", "updatedAt",
           "isDeveloper", coins, "playtimeCoins", "onboardingClaimed",
           "referralCode", "pendingReferralCode", bio
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
         ON CONFLICT (id) DO UPDATE SET
           image = COALESCE(EXCLUDED.image, "user".image),
           "isDeveloper" = EXCLUDED."isDeveloper",
           coins = EXCLUDED.coins,
           "playtimeCoins" = EXCLUDED."playtimeCoins",
           "onboardingClaimed" = EXCLUDED."onboardingClaimed",
           "referralCode" = COALESCE(EXCLUDED."referralCode", "user"."referralCode"),
           bio = COALESCE(EXCLUDED.bio, "user".bio)`,
        [
          uid,
          u.displayName || u.name || 'GameFaktory Player',
          u.email || `${uid}@migrated.gamefaktory.local`,
          false,
          u.logo || u.photoURL || null,
          now,
          now,
          Boolean(u.isDeveloper),
          Number(u.coins || 0),
          Number(u.playtimeCoins || 0),
          Boolean(u.onboardingClaimed),
          u.referralCode || null,
          u.pendingReferralCode || null,
          u.bio || 'Game dev crafting fun web experiences! 🎮',
        ],
      );

      if (Array.isArray(u.savedGames)) {
        for (const gameId of u.savedGames) {
          await pool.query(
            'INSERT INTO saved_games (user_id, game_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [uid, gameId],
          );
        }
      }

      if (Array.isArray(u.following)) {
        for (const targetId of u.following) {
          await pool.query(
            'INSERT INTO user_follows (follower_id, following_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [uid, targetId],
          );
        }
      }

      userCount++;
    }
    console.log(`Migrated ${userCount} users.`);

    // 2. Migrate Games + subcollections (likes & comments)
    console.log('Migrating Firestore games, likes, and comments...');
    const gamesSnap = await firestore.collection('games').get();
    let gameCount = 0;
    let likeCount = 0;
    let commentCount = 0;

    for (const docSnap of gamesSnap.docs) {
      const g = docSnap.data() || {};
      const url = g.link || g.url;
      if (!url) continue;

      const createdAt = g.createdAt?.toDate ? g.createdAt.toDate() : new Date();
      await pool.query(
        `INSERT INTO games (
           id, title, url, thumbnail, added_by_user_id, added_by_name,
           likes_count, comments_count, is_exclusive, created_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (id) DO UPDATE SET
           title = EXCLUDED.title,
           url = EXCLUDED.url,
           thumbnail = COALESCE(EXCLUDED.thumbnail, games.thumbnail),
           likes_count = EXCLUDED.likes_count,
           comments_count = EXCLUDED.comments_count`,
        [
          docSnap.id,
          g.title || 'Untitled Game',
          url,
          g.thumbnail || null,
          g.addedByUserId || null,
          g.addedByName || '',
          Number(g.likesCount || 0),
          Number(g.commentsCount || 0),
          Boolean(g.isExclusive),
          createdAt,
        ],
      );
      gameCount++;

      // Likes subcollection
      const likesSnap = await docSnap.ref.collection('likes').get();
      for (const likeDoc of likesSnap.docs) {
        await pool.query(
          'INSERT INTO game_likes (game_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [docSnap.id, likeDoc.id],
        );
        likeCount++;
      }

      // Comments subcollection
      const commentsSnap = await docSnap.ref.collection('comments').get();
      for (const cDoc of commentsSnap.docs) {
        const c = cDoc.data() || {};
        const cDate = c.createdAt?.toDate ? c.createdAt.toDate() : new Date();
        await pool.query(
          `INSERT INTO game_comments (id, game_id, user_id, user_name, user_logo, text, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (id) DO NOTHING`,
          [
            cDoc.id,
            docSnap.id,
            c.userId || 'unknown',
            c.userName || 'Anonymous',
            c.userLogo || null,
            c.text || '',
            cDate,
          ],
        );
        commentCount++;
      }
    }
    console.log(`Migrated ${gameCount} games, ${likeCount} likes, ${commentCount} comments.`);

    // 3. Migrate Referrals
    console.log('Migrating Firestore referrals...');
    const refsSnap = await firestore.collection('referrals').get();
    let refCount = 0;
    for (const refDoc of refsSnap.docs) {
      const r = refDoc.data() || {};
      await pool.query(
        `INSERT INTO referrals (code, owner_id, owner_name, uses)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (code) DO UPDATE SET uses = EXCLUDED.uses`,
        [refDoc.id, r.ownerId || 'unknown', r.ownerName || 'Anonymous', Number(r.uses || 0)],
      );
      refCount++;
    }
    console.log(`Migrated ${refCount} referrals.`);
    console.log('Firestore -> PostgreSQL migration complete!');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
