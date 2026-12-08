import test from "node:test";
import assert from "node:assert/strict";
import { UpstashVerificationBudget } from "./budget.ts";

process.env.TRUSTSHIELD_REDIS_NAMESPACE = "test-v11";

test("Upstash budget reserves atomically across concurrent instances and rejects exhaustion", async () => {
  const originalFetch = globalThis.fetch;
  let reservations = 0;
  let payload: any;
  globalThis.fetch = async (_input, init) => {
    payload = JSON.parse(String(init?.body));
    reservations += 1;
    return new Response(JSON.stringify([{ result: reservations <= 2 ? 1 : 0 }]), { status: 200 });
  };
  try {
    const first = new UpstashVerificationBudget("https://redis.example", "synthetic", { globalDailyRequests: 2 });
    const second = new UpstashVerificationBudget("https://redis.example", "synthetic", { globalDailyRequests: 2 });
    const results = await Promise.all([
      first.reserve("search", "investigation-a", 10),
      second.reserve("search", "investigation-b", 10),
      first.reserve("search", "investigation-c", 10),
    ]);
    assert.deepEqual(results, [true, true, false]);
    assert.equal(reservations, 3);
    assert.deepEqual(payload[0].slice(-7), ["1", "10", "2", "250000", "8", "12000", "90000"]);
  } finally { globalThis.fetch = originalFetch; }
});

test("Upstash budget fails closed when Redis is unavailable or malformed", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response("", { status: 503 });
  try { await assert.rejects(() => new UpstashVerificationBudget("https://redis.example", "synthetic").reserve("evidence", "investigation", 10), /unavailable/); }
  finally { globalThis.fetch = originalFetch; }
  globalThis.fetch = async () => new Response(JSON.stringify([{ error: "ERR" }]), { status: 200 });
  try { await assert.rejects(() => new UpstashVerificationBudget("https://redis.example", "synthetic").reserve("evidence", "investigation", 10), /invalid/); }
  finally { globalThis.fetch = originalFetch; }
});
