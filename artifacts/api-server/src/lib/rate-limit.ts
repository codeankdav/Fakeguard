import { getRedisNamespace, validateRedisNamespace } from "./redis-namespace.ts";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export interface RateLimitStore {
  incrementAndCheck(
    key: string,
    windowMs: number,
    limit: number,
  ): Promise<RateLimitResult>;
}

/**
 * In-memory rate-limit store for local development and isolated tests only.
 */
export class InMemoryRateLimitStore implements RateLimitStore {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();

  async incrementAndCheck(
    key: string,
    windowMs: number,
    limit: number,
  ): Promise<RateLimitResult> {
    const now = Date.now();
    const existing = this.buckets.get(key);

    if (!existing || now >= existing.resetAt) {
      const resetAt = now + windowMs;
      this.buckets.set(key, { count: 1, resetAt });
      return {
        allowed: 1 <= limit,
        remaining: Math.max(0, limit - 1),
        retryAfterSec: Math.ceil(windowMs / 1000),
      };
    }

    existing.count += 1;
    const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return {
      allowed: existing.count <= limit,
      remaining: Math.max(0, limit - existing.count),
      retryAfterSec,
    };
  }
}

/**
 * Distributed Upstash Redis REST rate-limit store for serverless production.
 */
export class UpstashRedisRateLimitStore implements RateLimitStore {
  private readonly restUrl: string;
  private readonly restToken: string;

  constructor(restUrl: string, restToken: string) {
    this.restUrl = restUrl;
    this.restToken = restToken;
  }

  async incrementAndCheck(
    key: string,
    windowMs: number,
    limit: number,
  ): Promise<RateLimitResult> {
    const ttlSec = Math.max(1, Math.ceil(windowMs / 1000));
    const namespacedKey = `${validateRedisNamespace(getRedisNamespace())}:${key}`;
    const luaScript =
      'local c = redis.call("INCR", KEYS[1]); local t = redis.call("TTL", KEYS[1]); if c == 1 or t < 0 then redis.call("EXPIRE", KEYS[1], ARGV[1]); t = tonumber(ARGV[1]); end; return {c, t}';

    const response = await fetch(`${this.restUrl.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.restToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([["EVAL", luaScript, "1", namespacedKey, String(ttlSec)]]),
      signal: AbortSignal.timeout(3000),
    });

    if (!response.ok) {
      throw new Error(`Upstash Redis error: ${response.status}`);
    }

    const data = (await response.json()) as Array<{ result?: [number, number]; error?: string }>;
    if (!Array.isArray(data) || data[0]?.error || !Array.isArray(data[0]?.result)) {
      throw new Error("Malformed Upstash Redis response");
    }

    const count = Number(data[0].result[0] ?? 1);
    const ttl = Number(data[0].result[1] ?? ttlSec);

    return {
      allowed: count <= limit,
      remaining: Math.max(0, limit - count),
      retryAfterSec: Math.max(1, ttl),
    };
  }
}

export class RateLimitUnavailableError extends Error {
  constructor(message = "Rate-limit service is temporarily unavailable.") {
    super(message);
    this.name = "RateLimitUnavailableError";
  }
}

/**
 * Creates the appropriate rate-limit store.
 * In production, requires Upstash Redis and never falls back to in-memory.
 */
export function createRateLimitStore(): RateLimitStore | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (url && token) {
    return new UpstashRedisRateLimitStore(url, token);
  }

  if (process.env.NODE_ENV === "production") {
    return null;
  }

  return new InMemoryRateLimitStore();
}
