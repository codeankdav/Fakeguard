import { createHash } from "node:crypto";

export type ProbeStatus = "healthy" | "unavailable" | "not_configured";
type CachedProbe = { expiresAt: number; status: ProbeStatus; pending?: Promise<ProbeStatus> };

const CACHE_TTL_MS = 30_000;
const PROBE_TIMEOUT_MS = 2_500;
const GROQ_PROBE_TIMEOUT_MS = 5_000;
const cache = new Map<string, CachedProbe>();

function cacheKey(name: string, values: string[]) {
  return `${name}:${createHash("sha256").update(values.join("\0")).digest("hex")}`;
}

async function cachedProbe(key: string, run: () => Promise<boolean>): Promise<ProbeStatus> {
  const now = Date.now();
  const existing = cache.get(key);
  if (existing?.pending) return existing.pending;
  if (existing && existing.expiresAt > now) return existing.status;

  const pending = (async () => {
    let status: ProbeStatus = "unavailable";
    try { status = await run() ? "healthy" : "unavailable"; } catch { status = "unavailable"; }
    cache.set(key, { status, expiresAt: Date.now() + CACHE_TTL_MS });
    return status;
  })();
  cache.set(key, { status: "unavailable", expiresAt: 0, pending });
  return pending;
}

async function boundedFetch(url: string, init: RequestInit, timeoutMs = PROBE_TIMEOUT_MS) {
  return fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(timeoutMs) });
}

async function statusProbe(key: string, url: string, headers: Record<string, string>): Promise<ProbeStatus> {
  return cachedProbe(key, async () => {
    const response = await boundedFetch(url, { method: "GET", headers });
    await response.body?.cancel();
    return response.ok;
  });
}

export function probeClerk(): Promise<ProbeStatus> {
  const secret = process.env.CLERK_SECRET_KEY?.trim();
  if (!secret) return Promise.resolve("not_configured");
  return statusProbe(cacheKey("clerk", [secret]), "https://api.clerk.com/v1/instance", { Authorization: `Bearer ${secret}` });
}

export type GroqProbeFailure = "timeout" | "network_error" | "http_error" | "invalid_response" | "model_unavailable";

export function probeGroq(onFailure?: (reason: GroqProbeFailure, statusCode?: number) => void): Promise<ProbeStatus> {
  const key = process.env.GROQ_API_KEY?.trim();
  const model = process.env.GROQ_MODEL?.trim();
  if (process.env.LLM_PROVIDER !== "groq" || !key || !model || !/^[A-Za-z0-9._/-]{1,120}$/.test(model)) return Promise.resolve("not_configured");
  return cachedProbe(cacheKey("groq", [key, model]), async () => {
    let response: Response;
    try {
      response = await boundedFetch("https://api.groq.com/openai/v1/models", {
        method: "GET",
        headers: { Authorization: `Bearer ${key}` },
      }, GROQ_PROBE_TIMEOUT_MS);
    } catch (error) {
      onFailure?.(error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network_error");
      return false;
    }
    if (!response.ok) {
      await response.body?.cancel();
      onFailure?.("http_error", response.status);
      return false;
    }
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      onFailure?.("invalid_response");
      return false;
    }
    if (!data || typeof data !== "object" || !Array.isArray((data as { data?: unknown }).data) || !(data as { data: unknown[] }).data.every((item) => item && typeof item === "object" && typeof (item as { id?: unknown }).id === "string")) {
      onFailure?.("invalid_response");
      return false;
    }
    const healthy = (data as { data: Array<{ id: string }> }).data.some((item) => item.id === model);
    if (!healthy) onFailure?.("model_unavailable");
    return healthy;
  });
}

export function probeUpstash(): Promise<ProbeStatus> {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return Promise.resolve("not_configured");
  let parsed: URL;
  try { parsed = new URL(url); } catch { return Promise.resolve("unavailable"); }
  if (parsed.protocol !== "https:") return Promise.resolve("unavailable");
  return cachedProbe(cacheKey("upstash", [parsed.origin, token]), async () => {
    const response = await boundedFetch(`${parsed.origin}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify([["PING"]]),
    });
    if (!response.ok) { await response.body?.cancel(); return false; }
    const data = await response.json() as Array<{ result?: unknown; error?: unknown }>;
    return Array.isArray(data) && data[0]?.result === "PONG" && !data[0]?.error;
  });
}
