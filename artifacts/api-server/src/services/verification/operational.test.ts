import test from "node:test";
import assert from "node:assert/strict";
import { cachedPublicEvidence, getVerificationUsage, resetVerificationUsageForTests } from "./operational.ts";

test("coalesces concurrent public evidence fetches and records cache efficiency", async () => {
  resetVerificationUsageForTests(); let calls = 0;
  const fetcher = async () => { calls += 1; await new Promise((resolve) => setTimeout(resolve, 5)); return { url: "https://example.com/a", contentType: "text/plain", body: "public passage" }; };
  const [first, second] = await Promise.all([cachedPublicEvidence("https://example.com/a", fetcher), cachedPublicEvidence("https://example.com/a", fetcher)]);
  assert.equal(calls, 1); assert.equal(first.body, second.body);
  const third = await cachedPublicEvidence("https://example.com/a", fetcher); assert.equal(third.body, "public passage");
  const metrics = getVerificationUsage().evidence as { cacheHits: number; cacheMisses: number };
  assert.equal(metrics.cacheMisses, 2); assert.equal(metrics.cacheHits, 1);
});

test("opens a source circuit after repeated failures", async () => {
  resetVerificationUsageForTests(); const failing = async () => { throw new Error("synthetic failure"); };
  for (let index = 0; index < 3; index += 1) await assert.rejects(() => cachedPublicEvidence("https://example.com/fail", failing));
  await assert.rejects(() => cachedPublicEvidence("https://example.com/fail", async () => ({ url: "https://example.com/fail", contentType: "text/plain", body: "should not run" })), /temporarily unavailable/);
});
