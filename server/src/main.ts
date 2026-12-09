import 'dotenv/config';
import 'reflect-metadata';
import express from 'express';
import { NestFactory } from '@nestjs/core';
import { toNodeHandler } from 'better-auth/node';
import { getMigrations } from 'better-auth/db/migration';
import { AppModule } from './app.module';
import { auth } from './auth/auth';

async function bootstrap() {
  // Ensure Better Auth tables & custom user columns exist on startup
  const { runMigrations } = await getMigrations(auth.options);
  await runMigrations();

  // Disable NestJS built-in bodyParser so Better Auth can read raw streams on /api/auth
  const app = await NestFactory.create(AppModule, { bodyParser: false });

  const frontendOrigins = process.env.FRONTEND_URL
    ? process.env.FRONTEND_URL.split(',').map((s) => s.trim())
    : [];

  const allowedOrigins = [
    ...frontendOrigins,
    'https://www.gamefaktory.com',
    'https://gamefaktory.com',
    'https://game-feed-mu.vercel.app',
    'http://localhost:5173',
  ];

  app.enableCors({
    origin: (origin, callback) => {
      if (
        !origin ||
        allowedOrigins.includes(origin) ||
        /^https:\/\/([a-z0-9-]+\.)*gamefaktory\.com$/i.test(origin) ||
        /^https:\/\/[a-z0-9-]+\.pages\.dev$/i.test(origin)
      ) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  const expressApp = app.getHttpAdapter().getInstance();
  const authHandler = toNodeHandler(auth);

  // Mount Better Auth handler before JSON body parsing (Express v5 wildcard syntax)
  expressApp.all('/api/auth/*splat', authHandler);

  // Enable JSON & URL-encoded body parsing for all other NestJS routes
  expressApp.use(express.json({ limit: '10mb' }));
  expressApp.use(express.urlencoded({ extended: true, limit: '10mb' }));

  const port = Number(process.env.PORT) || 4000;
  await app.listen(port);
  console.log(`GameFaktory NestJS server listening on http://localhost:${port}`);
}

bootstrap();
