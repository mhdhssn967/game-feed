import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import crypto from 'crypto';
import { Request } from 'express';
import { fromNodeHeaders } from 'better-auth/node';
import { auth } from '../auth/auth';
import { AuthGuard } from '../auth/auth.guard';
import { CurrentUser } from '../auth/auth.decorator';
import { DatabaseService } from '../db/database.service';

@Controller('api/users')
export class UsersController {
  constructor(private readonly db: DatabaseService) {}

  @Get('me')
  @UseGuards(AuthGuard)
  async getMe(@CurrentUser() user: any) {
    const savedRows = await this.db.query<{ gameId: string }>(
      'SELECT game_id AS "gameId" FROM saved_games WHERE user_id = $1',
      [user.id],
    );
    return {
      user: {
        ...user,
        savedGames: savedRows.map((r) => r.gameId),
      },
    };
  }

  @Patch('me')
  @UseGuards(AuthGuard)
  async updateMe(
    @Req() req: Request,
    @Body()
    body: {
      name?: string;
      image?: string;
      bio?: string;
      isDeveloper?: boolean;
      pendingReferralCode?: string;
    },
  ) {
    const allowed: Record<string, any> = {};
    if (typeof body.name === 'string') allowed.name = body.name;
    if (typeof body.image === 'string') allowed.image = body.image;
    if (typeof body.bio === 'string') allowed.bio = body.bio;
    if (typeof body.isDeveloper === 'boolean') allowed.isDeveloper = body.isDeveloper;
    if (typeof body.pendingReferralCode === 'string') {
      allowed.pendingReferralCode = body.pendingReferralCode;
    }

    await auth.api.updateUser({
      headers: fromNodeHeaders(req.headers),
      body: allowed,
    });

    const updated = await auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });

    return { user: updated?.user };
  }

  @Get('me/referral')
  @UseGuards(AuthGuard)
  async getMyReferral(@CurrentUser() user: any) {
    let code = user.referralCode || null;
    let uses = 0;

    if (!code) {
      const refRow = await this.db.queryOne<{ code: string; uses: number }>(
        'SELECT code, uses FROM referrals WHERE owner_id = $1 LIMIT 1',
        [user.id],
      );
      if (refRow) {
        code = refRow.code;
        uses = Number(refRow.uses || 0);
      }
    } else {
      const refRow = await this.db.queryOne<{ uses: number }>(
        'SELECT uses FROM referrals WHERE code = $1',
        [code],
      );
      uses = Number(refRow?.uses || 0);
    }

    return { referralCode: code, uses };
  }

  @Post('me/referral')
  @UseGuards(AuthGuard)
  async createMyReferral(@Req() req: Request, @CurrentUser() user: any) {
    const existing = await this.db.queryOne<{ code: string; uses: number }>(
      'SELECT code, uses FROM referrals WHERE owner_id = $1 LIMIT 1',
      [user.id],
    );
    if (existing) {
      return { referralCode: existing.code, uses: Number(existing.uses || 0) };
    }

    const code = 'GF-' + Math.random().toString(36).substring(2, 8).toUpperCase();
    await this.db.query(
      'INSERT INTO referrals (code, owner_id, owner_name, uses) VALUES ($1, $2, $3, 0)',
      [code, user.id, user.name || 'Anonymous'],
    );

    await auth.api.updateUser({
      headers: fromNodeHeaders(req.headers),
      body: { referralCode: code },
    });

    return { referralCode: code, uses: 0 };
  }

  @Post('claim-onboarding')
  @UseGuards(AuthGuard)
  async claimOnboarding(@Req() req: Request, @CurrentUser() user: any) {
    if (user.onboardingClaimed) {
      return {
        alreadyClaimed: true,
        validReferral: false,
        coinsAwarded: 0,
        coins: user.coins ?? 0,
      };
    }

    let validReferral = false;
    if (
      typeof user.pendingReferralCode === 'string' &&
      /^GF-[A-Z0-9]{6}$/.test(user.pendingReferralCode)
    ) {
      const ref = await this.db.queryOne<{ code: string; ownerId: string }>(
        'SELECT code, owner_id AS "ownerId" FROM referrals WHERE code = $1',
        [user.pendingReferralCode],
      );
      if (ref && ref.ownerId !== user.id) {
        validReferral = true;
        await this.db.query('UPDATE referrals SET uses = uses + 1 WHERE code = $1', [
          ref.code,
        ]);
        await this.db.query('UPDATE "user" SET coins = COALESCE(coins, 0) + 50 WHERE id = $1', [
          ref.ownerId,
        ]);
      }
    }

    const coinsAwarded = validReferral ? 75 : 50;
    const newCoins = (user.coins ?? 0) + coinsAwarded;

    await auth.api.updateUser({
      headers: fromNodeHeaders(req.headers),
      body: {
        onboardingClaimed: true,
        coins: newCoins,
      },
    });

    return {
      validReferral,
      coinsAwarded,
      coins: newCoins,
    };
  }

  @Post('award-playtime')
  @UseGuards(AuthGuard)
  async awardPlaytime(@Req() req: Request, @CurrentUser() user: any) {
    // Enforce a 4.5-minute cooldown between playtime coin awards to prevent abuse
    const lastLog = await this.db.queryOne<{ created_at: string }>(
      `SELECT created_at FROM playtime_logs WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [user.id],
    );
    if (lastLog?.created_at) {
      const elapsedMs = Date.now() - new Date(lastLog.created_at).getTime();
      if (elapsedMs < 270_000) {
        return {
          coins: user.coins ?? 0,
          playtimeCoins: user.playtimeCoins ?? 0,
          throttled: true,
        };
      }
    }

    const newCoins = (user.coins ?? 0) + 1;
    const newPlaytimeCoins = (user.playtimeCoins ?? 0) + 1;

    await auth.api.updateUser({
      headers: fromNodeHeaders(req.headers),
      body: {
        coins: newCoins,
        playtimeCoins: newPlaytimeCoins,
      },
    });

    await this.db.query(
      'INSERT INTO playtime_logs (id, user_id, seconds, coins_awarded) VALUES ($1, $2, $3, $4)',
      [crypto.randomUUID(), user.id, 300, 1],
    );

    return { coins: newCoins, playtimeCoins: newPlaytimeCoins };
  }

  @Get(':id')
  async getPublicProfile(@Param('id') userId: string, @Req() req: Request) {
    const session = await auth.api
      .getSession({ headers: fromNodeHeaders(req.headers) })
      .catch(() => null);
    const viewerId = session?.user?.id || null;

    const userRow = await this.db.queryOne(
      `SELECT id, name, image, bio, "isDeveloper"
       FROM "user"
       WHERE id = $1`,
      [userId],
    );

    const followersRow = await this.db.queryOne<{ count: string | number }>(
      'SELECT COUNT(*) AS count FROM user_follows WHERE following_id = $1',
      [userId],
    );
    const followingRow = await this.db.queryOne<{ count: string | number }>(
      'SELECT COUNT(*) AS count FROM user_follows WHERE follower_id = $1',
      [userId],
    );
    const savedRows = await this.db.query<{ gameId: string }>(
      'SELECT game_id AS "gameId" FROM saved_games WHERE user_id = $1',
      [userId],
    );

    let isFollowing = false;
    if (viewerId && viewerId !== userId) {
      const followRow = await this.db.queryOne(
        'SELECT 1 AS ok FROM user_follows WHERE follower_id = $1 AND following_id = $2',
        [viewerId, userId],
      );
      isFollowing = Boolean(followRow);
    }

    if (!userRow) {
      // Fallback profile for legacy/seeded developer IDs without a Better Auth account yet
      return {
        profile: {
          id: userId,
          name: 'Anonymous Player',
          logo: null,
          bio: 'Game dev crafting fun web experiences! 🎮',
          isDeveloper: false,
          followersCount: Number(followersRow?.count || 0),
          followingCount: Number(followingRow?.count || 0),
          isFollowing,
          savedGameIds: savedRows.map((r) => r.gameId),
        },
      };
    }

    return {
      profile: {
        id: userRow.id,
        name: userRow.name || 'Anonymous Player',
        logo: userRow.image || null,
        bio: userRow.bio || 'Game dev crafting fun web experiences! 🎮',
        isDeveloper: Boolean(userRow.isDeveloper),
        followersCount: Number(followersRow?.count || 0),
        followingCount: Number(followingRow?.count || 0),
        isFollowing,
        savedGameIds: savedRows.map((r) => r.gameId),
      },
    };
  }
}
