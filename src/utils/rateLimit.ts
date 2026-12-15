import { FastifyReply, FastifyRequest } from 'fastify';

interface RateBucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, RateBucket>();

export function clearRateLimitsForTests() {
  buckets.clear();
}

export function createRateLimitHook(options: {
  max: number;
  windowMs: number;
  keyPrefix: string;
}) {
  return async function rateLimitPreHandler(req: FastifyRequest, reply: FastifyReply) {
    // Allow internal Fastify inject tests without tripping rate limits on shared 127.0.0.1
    if (process.env.VITEST === 'true' && req.headers['x-enforce-rate-limit'] !== 'true') {
      return;
    }

    const now = Date.now();
    const ip = req.ip || 'unknown';
    const key = `${options.keyPrefix}:${ip}`;
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + options.windowMs });
      return;
    }

    existing.count += 1;
    if (existing.count > options.max) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      reply.header('Retry-After', String(retryAfterSec));
      return reply.status(429).send({
        error: 'Too many requests. Please wait a moment and try again.',
      });
    }
  };
}
