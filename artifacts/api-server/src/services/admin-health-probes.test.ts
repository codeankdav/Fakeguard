import assert from "node:assert/strict";
import { test } from "node:test";
import { probeClerk, probeGroq, probeUpstash } from "./admin-health-probes.ts";

test("provider health checks use bounded read-only endpoints and cache results", async () => {
  const originalFetch = globalThis.fetch;
  const originalTimeout = AbortSignal.timeout;
  const env = {
    CLERK_SECRET_KEY: process.env.CLERK_SECRET_KEY,
    LLM_PROVIDER: process.env.LLM_PROVIDER,
    GROQ_API_KEY: process.env.GROQ_API_KEY,
    GROQ_MODEL: process.env.GROQ_MODEL,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
  };
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const timeoutDurations: number[] = [];
  process.env.CLERK_SECRET_KEY = "synthetic-clerk-fixture";
  process.env.LLM_PROVIDER = "groq";
  process.env.GROQ_API_KEY = "synthetic-groq-fixture";
  process.env.GROQ_MODEL = "openai/gpt-oss-20b";
  process.env.UPSTASH_REDIS_REST_URL = "https://probe-unique-1.upstash.io";
  process.env.UPSTASH_REDIS_REST_TOKEN = "synthetic-upstash-fixture";
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith("/pipeline")) return new Response(JSON.stringify([{ result: "PONG" }]), { status: 200 });
    if (url === "https://api.groq.com/openai/v1/models") return new Response(JSON.stringify({ data: [{ id: "openai/gpt-oss-20b" }] }), { status: 200 });
    return new Response("ok", { status: 200 });
  };
  AbortSignal.timeout = ((milliseconds: number) => { timeoutDurations.push(milliseconds); return originalTimeout(milliseconds); }) as typeof AbortSignal.timeout;

  try {
    assert.deepEqual(await Promise.all([probeClerk(), probeGroq(), probeUpstash()]), ["healthy", "healthy", "healthy"]);
    assert.equal(calls.length, 3);
    assert.deepEqual(await Promise.all([probeClerk(), probeGroq(), probeUpstash()]), ["healthy", "healthy", "healthy"]);
    assert.equal(calls.length, 3, "a cached result should not issue another upstream request");
    assert.deepEqual(calls.map(({ url }) => url).sort(), [
      "https://api.clerk.com/v1/instance",
      "https://api.groq.com/openai/v1/models",
      "https://probe-unique-1.upstash.io/pipeline",
    ].sort());
    for (const { init } of calls) {
      assert.equal(init.redirect, "error");
      assert.equal(init.signal instanceof AbortSignal, true);
    }
    const groqCall = calls.find(({ url }) => url === "https://api.groq.com/openai/v1/models");
    assert.equal(groqCall?.init.method, "GET");
    assert.equal((groqCall?.init.headers as Record<string, string>)?.Authorization, "Bearer synthetic-groq-fixture");
    assert.equal((groqCall?.init.signal as AbortSignal).aborted, false);
    assert.deepEqual(timeoutDurations, [2_500, 5_000, 2_500]);
    assert.equal(calls.find(({ url }) => url.endsWith("/pipeline"))?.init.body, JSON.stringify([["PING"]]));
  } finally {
    globalThis.fetch = originalFetch;
    AbortSignal.timeout = originalTimeout;
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test("Groq health requires the configured model in a valid models response and reports sanitized failures", async () => {
  const originalFetch = globalThis.fetch;
  const env = { provider: process.env.LLM_PROVIDER, key: process.env.GROQ_API_KEY, model: process.env.GROQ_MODEL };
  process.env.LLM_PROVIDER = "groq";
  process.env.GROQ_API_KEY = "synthetic-groq-diagnostic-fixture";
  const diagnostics: Array<{ reason: string; statusCode: number | undefined }> = [];
  globalThis.fetch = async () => new Response(JSON.stringify({ data: [{ id: "different/model" }] }), { status: 200 });
  try {
    process.env.GROQ_MODEL = "openai/gpt-oss-120b";
    assert.equal(await probeGroq((reason, statusCode) => diagnostics.push({ reason, statusCode })), "unavailable");
    assert.equal(JSON.stringify(diagnostics), JSON.stringify([{ reason: "model_unavailable" }]));

    process.env.GROQ_MODEL = "openai/gpt-oss-malformed-response";
    globalThis.fetch = async () => new Response(JSON.stringify({ data: "not-a-list" }), { status: 200 });
    diagnostics.length = 0;
    assert.equal(await probeGroq((reason, statusCode) => diagnostics.push({ reason, statusCode })), "unavailable");
    assert.equal(JSON.stringify(diagnostics), JSON.stringify([{ reason: "invalid_response" }]));

    process.env.GROQ_MODEL = "openai/gpt-oss-http-error";
    globalThis.fetch = async () => new Response("private provider body", { status: 503 });
    diagnostics.length = 0;
    assert.equal(await probeGroq((reason, statusCode) => diagnostics.push({ reason, statusCode })), "unavailable");
    assert.equal(JSON.stringify(diagnostics), JSON.stringify([{ reason: "http_error", statusCode: 503 }]));
  } finally {
    globalThis.fetch = originalFetch;
    if (env.provider === undefined) delete process.env.LLM_PROVIDER; else process.env.LLM_PROVIDER = env.provider;
    if (env.key === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = env.key;
    if (env.model === undefined) delete process.env.GROQ_MODEL; else process.env.GROQ_MODEL = env.model;
  }
});

test("missing service credentials report not configured without network requests", async () => {
  const originalFetch = globalThis.fetch;
  const env = ["CLERK_SECRET_KEY", "LLM_PROVIDER", "GROQ_API_KEY", "GROQ_MODEL", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"] as const;
  const previous = Object.fromEntries(env.map((key) => [key, process.env[key]]));
  for (const key of env) delete process.env[key];
  globalThis.fetch = async () => { throw new Error("unexpected network request"); };
  try {
    assert.deepEqual(await Promise.all([probeClerk(), probeGroq(), probeUpstash()]), ["not_configured", "not_configured", "not_configured"]);
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of env) {
      const value = previous[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});
