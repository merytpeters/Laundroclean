import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import type { Options, RateLimitRequestHandler, Store } from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import type { NextFunction, Request, Response } from 'express';
import { TokenType } from '@prisma/client';
import config from '../config/config.js';
import { getRedis } from './redis.js';
import logger from './logger.js';
import tokenService from '../modules/token/token.service.js';

type RedisReplyValue = string | number | boolean;
type RedisReply = RedisReplyValue | RedisReplyValue[];

type RateLimitInfo = {
  key: string;
  used: number;
  limit: number;
  resetTime?: Date;
};

type RateLimitRequest = Request & {
  rateLimit?: RateLimitInfo;
};

const requestPath = (req: Request): string =>
  (req.originalUrl ?? req.url ?? '').split('?')[0] || '/';

const makeStore = (prefix: string): Store | undefined => {
  // Tests and CI use express-rate-limit's in-memory store for deterministic runs.
  if (config.NODE_ENV === 'test') return undefined;
  if (process.env.CI === 'true' || process.env.GITHUB_ACTIONS === 'true') return undefined;

  try {
    const redis = getRedis();
    if (!redis) throw new Error('Redis client not available');

    const sendCommand = async (...args: string[]): Promise<RedisReply> => {
      const [command, ...commandArgs] = args;
      if (!command) throw new Error('Empty Redis command');
      return (await redis.call(command, commandArgs)) as RedisReply;
    };

    if (config.NODE_ENV === 'development') {
      logger.info(`Rate limiter "${prefix}" using Redis (prefix rl:${prefix}:)`);
    }

    return new RedisStore({
      sendCommand,
      prefix: `rl:${prefix}:`,
    });
  } catch (err) {
    // Fall back to memory if Redis is unavailable; never fail normal requests because of diagnostics.
    if (config.NODE_ENV === 'development') {
      logger.warn(
        `Rate limiter "${prefix}" falling back to memory: ${err instanceof Error ? err.message : String(err)}`
      );
    }
    return undefined;
  }
};

/**
 * A signed access token identifies the authenticated user even when a limiter runs
 * before UserAuth.authenticate(). Invalid, expired or refresh-only tokens are not
 * trusted for user isolation and fall back to the IP bucket.
 */
const getAuthenticatedUserId = (req: Request): string | undefined => {
  if (req.user?.id) return req.user.id;

  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return undefined;

  const token = authHeader.slice(7).trim();
  if (!token) return undefined;

  try {
    const decoded = tokenService.verifyToken(token);
    if (!decoded.id || !decoded.type || decoded.tokenType !== TokenType.ACCESS) {
      return undefined;
    }
    return decoded.id;
  } catch {
    // Invalid tokens must not be able to choose their own rate-limit bucket.
    return undefined;
  }
};

export const rateLimitKeyByIp = (req: Request): string =>
  // ipKeyGenerator expects the IP string, not the Express request object.
  `ip:${ipKeyGenerator(req.ip ?? 'unknown')}`;

export const rateLimitKeyResolver = (req: Request): string => {
  const userId = getAuthenticatedUserId(req);
  if (userId) return `user:${userId}`;
  return rateLimitKeyByIp(req);
};

const createRejectionHandler = (prefix: string): Options['handler'] => {
  return (req, res, _next, options) => {
    if (config.NODE_ENV === 'development') {
      const info = (req as RateLimitRequest).rateLimit;
      logger.warn(
        `[rate-limit:${prefix}] blocked ${req.method} ${requestPath(req)} ` +
          `key=${info?.key ?? rateLimitKeyResolver(req)} ` +
          `hits=${info?.used ?? 'unknown'}/${info?.limit ?? options.max ?? 'unknown'} ` +
          `reset=${info?.resetTime?.toISOString() ?? 'unknown'}`
      );
    }

    res.status(options.statusCode).send(options.message);
  };
};

export const createRateLimiter = (
  prefix: string,
  options: Partial<Options>,
  keyResolver: (req: Request) => string = rateLimitKeyResolver
): RateLimitRequestHandler => {
  const store = makeStore(prefix);
  const windowMs = typeof options.windowMs === 'number' ? options.windowMs : undefined;
  const retryAfterSec = windowMs === undefined ? undefined : Math.ceil(windowMs / 1000);

  return rateLimit({
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: createRejectionHandler(prefix),
    message:
      retryAfterSec === undefined
        ? { error: 'Rate limit exceeded' }
        : { error: 'Rate limit exceeded', retryAfter: retryAfterSec },
    ...(store ? { store } : {}),
    ...options,
    keyGenerator: keyResolver,
  });
};

export const rateLimitDiagnostics = (
  req: Request,
  _res: Response,
  next: NextFunction
): void => {
  if (config.NODE_ENV === 'development' && config.RATE_LIMIT_DEBUG) {
    const info = (req as RateLimitRequest).rateLimit;
    if (info) {
      logger.info(
        `[rate-limit:request] ${req.method} ${requestPath(req)} key=${info.key} ` +
          `hits=${info.used}/${info.limit} reset=${info.resetTime?.toISOString() ?? 'unknown'}`
      );
    }
  }
  next();
};

export const globalLimiter = createRateLimiter('global', {
  windowMs: config.RL_GLOBAL_WINDOW_MS,
  max: config.RL_GLOBAL_MAX,
  message: {
    error: 'Too many requests',
    retryAfter: Math.ceil(config.RL_GLOBAL_WINDOW_MS / 1000),
  },
});

export const bookingLimiter = createRateLimiter('booking', {
  windowMs: config.RL_BOOKING_WINDOW_MS,
  max: config.RL_BOOKING_MAX,
});

// Auth endpoints are intentionally IP-only: a Bearer token must never let a
// caller choose a separate bucket for login, refresh, or password reset abuse.
export const authLimiter = createRateLimiter(
  'auth',
  {
    windowMs: config.RL_AUTH_WINDOW_MS,
    max: config.RL_AUTH_MAX,
    skipSuccessfulRequests: true,
  },
  rateLimitKeyByIp
);

// Helper to clear rate limit keys used by the stores (useful for tests)
export const resetRateLimit = async (prefix?: string) => {
  if (config.NODE_ENV === 'test') return;

  const redis = getRedis();
  if (!redis) return;

  try {
    const pattern = prefix ? `rl:${prefix}:*` : 'rl:*';
    const keys: string[] = [];
    let cursor = '0';

    do {
      const [nextCursor, found] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', '100');
      cursor = nextCursor;
      keys.push(...(found ?? []));
    } while (cursor !== '0');

    if (keys.length > 0) {
      await redis.del(...keys);
    }
  } catch (err) {
    // Swallow errors so rate-limit maintenance never breaks the app.
  }
};

// Close the internal Redis client used by the rate limiter (tests/global teardown)
export const closeRateLimiter = async () => {
  try {
    const redis = getRedis();
    if (redis && typeof redis.quit === 'function') {
      await redis.quit();
    } else if (redis && typeof redis.disconnect === 'function') {
      redis.disconnect();
    }
  } catch (err) {
    // Ignore close errors during shutdown.
  }
};
