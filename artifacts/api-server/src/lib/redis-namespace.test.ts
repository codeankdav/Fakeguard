import test from "node:test";
import assert from "node:assert/strict";
import { validateRedisNamespace, requireRedisNamespaceForVerification } from "./redis-namespace.ts";

test("rejects unsafe and reserved namespaces and requires dedicated Preview namespace", () => {
  for (const value of ["", "V1", "all", "flush", "v1:preview", "preview space"]) assert.throws(() => validateRedisNamespace(value), /TRUSTSHIELD_REDIS_NAMESPACE|namespace/);
  assert.throws(() => validateRedisNamespace("v1", { requireDedicated: true }), /dedicated/);
  assert.throws(() => requireRedisNamespaceForVerification({}), /required/);
  assert.equal(requireRedisNamespaceForVerification({ TRUSTSHIELD_REDIS_NAMESPACE: "preview-v11" }), "preview-v11");
});

test("namespaces cannot be confused with destructive Redis commands", () => {
  assert.doesNotMatch("preview-v11:verification:2026-01-01", /FLUSHALL|FLUSHDB/i);
  assert.doesNotMatch("preview-v11:rl:analyze:day:user", /FLUSHALL|FLUSHDB/i);
});
