import test from "node:test";
import assert from "node:assert/strict";
import { parseAllowedOrigins, createCorsOptions, getPublicAppOrigin } from "./security.ts";
import { InMemoryRateLimitStore, createRateLimitStore } from "./rate-limit.ts";

function checkCorsOrigin(
  corsOpts: ReturnType<typeof createCorsOptions>,
  origin: string | undefined,
): Promise<{ err: Error | null; allowed: boolean }> {
  return new Promise((resolve) => {
    const fn = corsOpts.origin as (
      origin: string | undefined,
      cb: (err: Error | null, allow?: boolean) => void,
    ) => void;
    fn(origin, (err, allow) => resolve({ err, allowed: Boolean(allow) }));
  });
}

test("CORS allows production origin, configured dev origin, and requests without Origin", async () => {
  const allowed = parseAllowedOrigins("https://preview.trustshield.app,https://trustshield-one.vercel.app", "development");
  const opts = createCorsOptions(allowed);

  assert.deepEqual(await checkCorsOrigin(opts, "https://trustshield-one.vercel.app"), {
    err: null,
    allowed: true,
  });
  assert.deepEqual(await checkCorsOrigin(opts, "http://localhost:5173"), {
    err: null,
    allowed: true,
  });
  assert.deepEqual(await checkCorsOrigin(opts, "https://preview.trustshield.app"), {
    err: null,
    allowed: true,
  });
  assert.deepEqual(await checkCorsOrigin(opts, undefined), {
    err: null,
    allowed: true,
  });
});

test("CORS rejects untrusted and malformed origins", async () => {
  const allowed = parseAllowedOrigins("*", "production");
  const opts = createCorsOptions(allowed);

  const untrusted = await checkCorsOrigin(opts, "https://evil.example.com");
  assert.ok(untrusted.err instanceof Error);
  assert.equal(untrusted.allowed, false);

  const malformed = await checkCorsOrigin(opts, "not-a-valid-origin");
  assert.ok(malformed.err instanceof Error);
  assert.equal(malformed.allowed, false);

  const devInProd = await checkCorsOrigin(opts, "http://localhost:5173");
  assert.ok(devInProd.err instanceof Error);
  assert.equal(devInProd.allowed, false);
});

test("InMemoryRateLimitStore enforces per-user limits, separate users, and Retry-After", async () => {
  const store = new InMemoryRateLimitStore();

  for (let i = 0; i < 5; i++) {
    const res = await store.incrementAndCheck("rl:analyze:min:user_a", 60_000, 5);
    assert.equal(res.allowed, true);
  }

  const blocked = await store.incrementAndCheck("rl:analyze:min:user_a", 60_000, 5);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);

  const userB = await store.incrementAndCheck("rl:analyze:min:user_b", 60_000, 5);
  assert.equal(userB.allowed, true);
});

test("createRateLimitStore fails closed in production without Upstash Redis", () => {
  const prevEnv = process.env.NODE_ENV;
  const prevUrl = process.env.UPSTASH_REDIS_REST_URL;
  const prevToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  try {
    process.env.NODE_ENV = "production";
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    assert.equal(createRateLimitStore(), null);
  } finally {
    process.env.NODE_ENV = prevEnv;
    if (prevUrl !== undefined) process.env.UPSTASH_REDIS_REST_URL = prevUrl;
    if (prevToken !== undefined) process.env.UPSTASH_REDIS_REST_TOKEN = prevToken;
  }
});

test("getPublicAppOrigin enforces canonical origin and HTTPS in production", () => {
  assert.equal(
    getPublicAppOrigin("https://trustshield-one.vercel.app/some/path", "production"),
    "https://trustshield-one.vercel.app",
  );
  assert.throws(
    () => getPublicAppOrigin("http://trustshield-one.vercel.app", "production"),
    /HTTPS/,
  );
  assert.equal(
    getPublicAppOrigin("http://localhost:5173", "development"),
    "http://localhost:5173",
  );
});

import { UpstashRedisRateLimitStore } from "./rate-limit.ts";

test("UpstashRedisRateLimitStore executes atomic EVAL and handles malformed/error responses", async () => {
  const originalFetch = globalThis.fetch;
  let callCount = 0;

  try {
    globalThis.fetch = (async (_url: any, init: any) => {
      callCount++;
      const body = JSON.parse(init.body);
      assert.equal(body[0][0], "EVAL");
      assert.equal(body[0][2], "1");
      return new Response(JSON.stringify([{ result: [callCount, 60] }]), { status: 200 });
    }) as typeof fetch;

    const store = new UpstashRedisRateLimitStore("https://redis.example.com", "secret-token");
    const results = await Promise.all([
      store.incrementAndCheck("rl:test:1", 60_000, 2),
      store.incrementAndCheck("rl:test:1", 60_000, 2),
      store.incrementAndCheck("rl:test:1", 60_000, 2),
    ]);
    assert.equal(results[0].allowed, true);
    assert.equal(results[1].allowed, true);
    assert.equal(results[2].allowed, false);
    assert.equal(results[2].retryAfterSec, 60);

    // Malformed response
    globalThis.fetch = (async () =>
      new Response(JSON.stringify([{ error: "ERR script" }]), { status: 200 })) as typeof fetch;
    await assert.rejects(() => store.incrementAndCheck("rl:test:1", 60_000, 2), /Malformed/);

    // HTTP 500 failure
    globalThis.fetch = (async () => new Response("down", { status: 500 })) as typeof fetch;
    await assert.rejects(() => store.incrementAndCheck("rl:test:1", 60_000, 2), /Upstash Redis error/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Preview CORS trusts only exact platform-provided deployment and branch origins", async () => {
  const env = { VERCEL: "1", VERCEL_ENV: "preview", VERCEL_URL: "trustshield-test.vercel.app", VERCEL_BRANCH_URL: "trustshield-git-feature.vercel.app" };
  const opts = createCorsOptions(parseAllowedOrigins("", "production", env));
  for (const host of [env.VERCEL_URL, env.VERCEL_BRANCH_URL]) {
    assert.equal((await checkCorsOrigin(opts, `https://${host}`)).allowed, true);
  }
  for (const origin of ["https://unrelated.vercel.app", "https://trustshield-test.vercel.app.evil.example", "http://trustshield-test.vercel.app", "null"]) {
    assert.equal((await checkCorsOrigin(opts, origin)).allowed, false);
  }
  const production = createCorsOptions(parseAllowedOrigins("", "production", {...env, VERCEL_ENV: "production"}));
  assert.equal((await checkCorsOrigin(production, `https://${env.VERCEL_URL}`)).allowed, false);
  const malformed = parseAllowedOrigins("", "production", {...env, VERCEL_URL: "evil.example", VERCEL_BRANCH_URL: "user@trustshield.vercel.app"});
  assert.equal(malformed.has("https://evil.example"), false);
  assert.equal(malformed.has("https://trustshield.vercel.app"), false);
});
