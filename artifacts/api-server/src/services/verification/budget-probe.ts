import { createHash } from "node:crypto";
import { requireRedisNamespaceForVerification, validateRedisNamespace } from "../../lib/redis-namespace.ts";
import { UpstashVerificationBudget } from "./budget.ts";

export function previewBudgetProbeAvailable(env: NodeJS.ProcessEnv = process.env) {
  return env.VERCEL_ENV === "preview" && env.VERCEL_GIT_COMMIT_REF === "feature/v1.1-verification";
}

// Explicit administrator action only, never called by a GET/health probe.
// Four isolated counters expire within 25 hours. No existing keys are deleted.
export async function probePreviewBudget(env: NodeJS.ProcessEnv = process.env) {
  if (!previewBudgetProbeAvailable(env)) throw new Error("Budget probe is restricted to the approved preview branch.");
  const namespace = requireRedisNamespaceForVerification(env);
  const url = new URL(env.UPSTASH_REDIS_REST_URL ?? "");
  if (url.protocol !== "https:" || !url.hostname.endsWith(".upstash.io") || url.username || url.password || url.port || url.search || url.hash || url.pathname !== "/" || !env.UPSTASH_REDIS_REST_TOKEN) throw new Error("Approved HTTPS Redis configuration is required.");
  const probeNamespace = validateRedisNamespace(`probe-${createHash("sha256").update(namespace + ":activation-20261223").digest("hex").slice(0, 20)}`, { requireDedicated: true });
  const limits = { globalDailyRequests: 2, globalDailyTokens: 20, investigationRequests: 2, investigationTokens: 20 };
  const first = new UpstashVerificationBudget(url.origin, env.UPSTASH_REDIS_REST_TOKEN, limits, probeNamespace);
  const second = new UpstashVerificationBudget(url.origin, env.UPSTASH_REDIS_REST_TOKEN, limits, probeNamespace);
  const results = await Promise.all([first.reserve("search", "concurrency-probe", 10), second.reserve("search", "concurrency-probe", 10), first.reserve("search", "concurrency-probe", 10)]);
  const accepted = results.filter(Boolean).length;
  if (accepted !== 2) throw new Error("Budget probe did not accept exactly two concurrent reservations. It may already have run today; inspect before retrying.");
  return { status: "passed", accepted: 2, denied: 1, temporaryKeys: 4, expiresWithinHours: 25 };
}
