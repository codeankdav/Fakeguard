import { createHash, randomUUID } from "node:crypto";
import type { RequestBudget } from "./types.ts";
import { requireRedisNamespaceForVerification } from "../../lib/redis-namespace.ts";

export interface VerificationBudgetLimits { globalDailyRequests: number; globalDailyTokens: number; investigationRequests: number; investigationTokens: number; }

const DEFAULT_LIMITS: VerificationBudgetLimits = { globalDailyRequests: 500, globalDailyTokens: 250_000, investigationRequests: 8, investigationTokens: 12_000 };

export class UpstashVerificationBudget implements RequestBudget {
  private readonly limits: VerificationBudgetLimits;
  private readonly restUrl: string;
  private readonly restToken: string;
  private readonly namespace?: string;
  constructor(restUrl: string, restToken: string, limits: Partial<VerificationBudgetLimits> = {}, namespace?: string) { this.namespace = namespace; this.restUrl = restUrl; this.restToken = restToken; this.limits = { ...DEFAULT_LIMITS, ...limits }; }
  async reserve(kind: "extraction" | "search" | "fact_check" | "evidence" | "adjudication", investigationId: string, tokens: number): Promise<boolean> {
    const day = new Date().toISOString().slice(0, 10);
    const safeId = createHash("sha256").update(investigationId).digest("hex").slice(0, 32);
    const requestIncrement = 1;
    const tokenIncrement = Math.max(0, Math.ceil(tokens));
    const prefix = `${this.namespace ?? requireRedisNamespaceForVerification()}:verification:${day}`;
    const keys = [`${prefix}:global:requests`, `${prefix}:global:tokens`, `${prefix}:investigation:${safeId}:requests`, `${prefix}:investigation:${safeId}:tokens`];
    const script = 'local gr=tonumber(redis.call("GET",KEYS[1]) or "0"); local gt=tonumber(redis.call("GET",KEYS[2]) or "0"); local ir=tonumber(redis.call("GET",KEYS[3]) or "0"); local it=tonumber(redis.call("GET",KEYS[4]) or "0"); if gr+tonumber(ARGV[1])>tonumber(ARGV[3]) or gt+tonumber(ARGV[2])>tonumber(ARGV[4]) or ir+tonumber(ARGV[1])>tonumber(ARGV[5]) or it+tonumber(ARGV[2])>tonumber(ARGV[6]) then return 0 end; redis.call("INCRBY",KEYS[1],ARGV[1]); redis.call("INCRBY",KEYS[2],ARGV[2]); redis.call("INCRBY",KEYS[3],ARGV[1]); redis.call("INCRBY",KEYS[4],ARGV[2]); for i=1,4 do redis.call("EXPIRE",KEYS[i],ARGV[7]) end; return 1';
    const response = await fetch(`${this.restUrl.replace(/\/$/, "")}/pipeline`, { method: "POST", headers: { authorization: `Bearer ${this.restToken}`, "content-type": "application/json" }, body: JSON.stringify([["EVAL", script, "4", ...keys, String(requestIncrement), String(tokenIncrement), String(this.limits.globalDailyRequests), String(this.limits.globalDailyTokens), String(this.limits.investigationRequests), String(this.limits.investigationTokens), "90000"]]), signal: AbortSignal.timeout(3_000) });
    if (!response.ok) throw new Error("Verification budget service unavailable.");
    const data = await response.json() as Array<{ result?: number; error?: string }>;
    if (!Array.isArray(data) || data[0]?.error || typeof data[0]?.result !== "number") throw new Error("Verification budget response invalid.");
    return data[0].result === 1;
  }
}

// Logger request IDs can repeat after a serverless cold start. Allocate once per report,
// then reuse this identifier for every reservation in that report.
export function createVerificationInvestigationId(): string { return randomUUID(); }

export function createVerificationBudget(): UpstashVerificationBudget | null {
  if (process.env.VERIFICATION_BUDGET_ATOMIC !== "true") return null;
  requireRedisNamespaceForVerification();
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim(); const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  return url && token ? new UpstashVerificationBudget(url, token) : null;
}
