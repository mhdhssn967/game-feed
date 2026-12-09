import 'dotenv/config';
import { betterAuth } from 'better-auth';
import { getSharedDatabaseInstance } from '../db/database.service';

export const auth = betterAuth({
  database: getSharedDatabaseInstance() as any,
  baseURL: process.env.BETTER_AUTH_URL || 'http://localhost:4000',
  secret:
    process.env.BETTER_AUTH_SECRET ||
    'gf-local-dev-secret-change-me-in-production-9f8e7d6c',
  trustedOrigins: [
    ...(process.env.FRONTEND_URL
      ? process.env.FRONTEND_URL.split(',').map((s) => s.trim())
      : []),
    'https://www.gamefaktory.com',
    'https://gamefaktory.com',
    'https://game-feed-mu.vercel.app',
    'https://*.gamefaktory.com',
    'https://*.pages.dev',
    'http://localhost:5173',
    'http://localhost:4000',
  ],
  advanced: {
    cookiePrefix: 'gf_feed',
    defaultCookieAttributes: {
      sameSite: process.env.BETTER_AUTH_URL?.startsWith('https://') ? 'none' : 'lax',
      secure: Boolean(process.env.BETTER_AUTH_URL?.startsWith('https://')),
    },
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
  },
  user: {
    additionalFields: {
      isDeveloper: {
        type: 'boolean',
        required: false,
        defaultValue: false,
      },
      coins: {
        type: 'number',
        required: false,
        defaultValue: 0,
      },
      playtimeCoins: {
        type: 'number',
        required: false,
        defaultValue: 0,
      },
      onboardingClaimed: {
        type: 'boolean',
        required: false,
        defaultValue: false,
      },
      referralCode: {
        type: 'string',
        required: false,
      },
      pendingReferralCode: {
        type: 'string',
        required: false,
      },
      bio: {
        type: 'string',
        required: false,
        defaultValue: 'Game dev crafting fun web experiences! 🎮',
      },
    },
  },
});

export type AuthSession = typeof auth.$Infer.Session;
