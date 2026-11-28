import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { TokenType, UserType } from '@prisma/client';
import config from '../../src/config/config';
import { createRateLimiter, rateLimitKeyByIp } from '../../src/middlewares/rateLimiter';

const createTestApp = (max: number) => {
  const app = express();
  // Allow X-Forwarded-For to simulate distinct client IPs in this isolated test app.
  app.set('trust proxy', true);
  app.post(
    '/limited',
    createRateLimiter('test-identity', { windowMs: 60_000, max }),
    (_req, res) => res.status(200).json({ ok: true })
  );
  return app;
};

const accessToken = (userId: string) =>
  jwt.sign(
    {
      id: userId,
      type: UserType.CLIENT,
      tokenType: TokenType.ACCESS,
    },
    config.JWT_SECRET,
    { expiresIn: '5m' }
  );

const refreshToken = (userId: string) =>
  jwt.sign(
    {
      id: userId,
      type: UserType.CLIENT,
      tokenType: TokenType.REFRESH,
    },
    config.JWT_SECRET,
    { expiresIn: '5m' }
  );

describe('rate limiter identity resolution', () => {
  it('isolates authenticated users even when the limiter runs before authentication', async () => {
    const app = createTestApp(2);
    const tokenA = accessToken('user-a');
    const tokenB = accessToken('user-b');

    for (let i = 0; i < 2; i++) {
      const res = await request(app).post('/limited').set('Authorization', `Bearer ${tokenA}`);
      expect(res.status).toBe(200);
    }

    const blocked = await request(app)
      .post('/limited')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toHaveProperty('error', 'Rate limit exceeded');

    // A different signed access token must get its own bucket.
    const otherUser = await request(app)
      .post('/limited')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(otherUser.status).toBe(200);
  });

  it('uses an IP bucket for unauthenticated and refresh-token requests', async () => {
    const app = createTestApp(1);

    const unauthenticated = await request(app).post('/limited');
    expect(unauthenticated.status).toBe(200);

    const blockedRefreshToken = await request(app)
      .post('/limited')
      .set('Authorization', `Bearer ${refreshToken('user-a')}`);
    expect(blockedRefreshToken.status).toBe(429);
  });

  it('falls back to the IP bucket for malformed access tokens', async () => {
    const app = createTestApp(1);

    const unauthenticated = await request(app).post('/limited');
    expect(unauthenticated.status).toBe(200);

    const invalidToken = await request(app)
      .post('/limited')
      .set('Authorization', 'Bearer not-a-jwt');
    expect(invalidToken.status).toBe(429);
  });

  it('isolates unauthenticated requests by client IP', async () => {
    const app = createTestApp(1);

    const firstIp = await request(app).post('/limited').set('X-Forwarded-For', '203.0.113.10');
    const secondIp = await request(app).post('/limited').set('X-Forwarded-For', '203.0.113.11');

    expect(firstIp.status).toBe(200);
    expect(secondIp.status).toBe(200);
  });

  it('keeps auth-sensitive buckets IP-only even with a valid Bearer token', async () => {
    const app = express();
    app.set('trust proxy', true);
    app.post(
      '/auth-like',
      createRateLimiter(
        'test-auth-ip',
        { windowMs: 60_000, max: 1 },
        rateLimitKeyByIp
      ),
      (_req, res) => res.status(200).json({ ok: true })
    );

    const first = await request(app)
      .post('/auth-like')
      .set('Authorization', `Bearer ${accessToken('user-a')}`);
    const second = await request(app)
      .post('/auth-like')
      .set('Authorization', `Bearer ${accessToken('user-b')}`);

    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
  });
});
