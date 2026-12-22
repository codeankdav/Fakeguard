import { createHash } from "node:crypto";

export type UsageKind = "extraction" | "search" | "fact_check" | "evidence" | "adjudication";
export interface VerificationUsage { requests: number; measuredTokens: number; estimatedTokens: number; failures: number; totalLatencyMs: number; cacheHits: number; cacheMisses: number; }

const usage: Record<UsageKind, VerificationUsage> = Object.fromEntries(["extraction", "search", "fact_check", "evidence", "adjudication"].map((key) => [key, { requests: 0, measuredTokens: 0, estimatedTokens: 0, failures: 0, totalLatencyMs: 0, cacheHits: 0, cacheMisses: 0 }])) as Record<UsageKind, VerificationUsage>;
const cache = new Map<string, { expiresAt: number; value: { url: string; contentType: string; body: string } }>();
const pending = new Map<string, Promise<{ url: string; contentType: string; body: string }>>();
const breaker = new Map<string, { failures: number; openedUntil: number }>();
const CACHE_TTL_MS = Math.max(60_000, Number(process.env.VERIFICATION_EVIDENCE_CACHE_TTL_MS ?? 900_000));
const MAX_FAILURES = 3;

function key(url: string) { return createHash("sha256").update(url).digest("hex"); }
export function recordVerificationUsage(kind: UsageKind, data: { estimatedTokens?: number; measuredTokens?: number; latencyMs?: number; failure?: boolean; cacheHit?: boolean }) { const item = usage[kind]; item.requests += 1; item.estimatedTokens += data.estimatedTokens ?? 0; item.measuredTokens += data.measuredTokens ?? 0; item.totalLatencyMs += data.latencyMs ?? 0; if (data.failure) item.failures += 1; if (data.cacheHit) item.cacheHits += 1; else if (data.cacheHit === false) item.cacheMisses += 1; }
export function getVerificationUsage() { return Object.fromEntries(Object.entries(usage).map(([kind, item]) => [kind, { ...item, averageLatencyMs: item.requests ? Math.round(item.totalLatencyMs / item.requests) : null, measured: item.measuredTokens > 0 }])); }
export function resetVerificationUsageForTests() { for (const item of Object.values(usage)) Object.assign(item, { requests: 0, measuredTokens: 0, estimatedTokens: 0, failures: 0, totalLatencyMs: 0, cacheHits: 0, cacheMisses: 0 }); cache.clear(); pending.clear(); breaker.clear(); }

export async function cachedPublicEvidence(url: string, fetcher: () => Promise<{ url: string; contentType: string; body: string }>) {
  const cacheKey = key(url); const now = Date.now(); const existing = cache.get(cacheKey);
  if (existing && existing.expiresAt > now) { recordVerificationUsage("evidence", { cacheHit: true }); return existing.value; }
  recordVerificationUsage("evidence", { cacheHit: false });
  const active = pending.get(cacheKey); if (active) return active;
  const state = breaker.get(cacheKey); if (state && state.openedUntil > now) throw new Error("Evidence source temporarily unavailable.");
  const started = Date.now();
  const request = fetcher().then((value) => { cache.set(cacheKey, { value, expiresAt: Date.now() + CACHE_TTL_MS }); breaker.delete(cacheKey); recordVerificationUsage("evidence", { latencyMs: Date.now() - started }); return value; }).catch((error) => { const current = breaker.get(cacheKey) ?? { failures: 0, openedUntil: 0 }; current.failures += 1; if (current.failures >= MAX_FAILURES) current.openedUntil = Date.now() + 60_000; breaker.set(cacheKey, current); recordVerificationUsage("evidence", { latencyMs: Date.now() - started, failure: true }); throw error; }).finally(() => pending.delete(cacheKey));
  pending.set(cacheKey, request); return request;
}
