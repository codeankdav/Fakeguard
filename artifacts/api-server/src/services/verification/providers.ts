import { WikipediaSearchProvider } from './wikipedia.ts';
import { VerificationProviderError, type FactCheckProvider, type SearchProvider, type SearchResult } from "./types.ts";

const PROVIDER_TIMEOUT_MS = 5_000;

function withTimeout(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(PROVIDER_TIMEOUT_MS);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

function safeString(value: unknown, max = 500): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, max) : undefined;
}

function assertArray(value: unknown, name: string): unknown[] {
  if (!Array.isArray(value)) throw new VerificationProviderError("INVALID_RESPONSE", `Provider response did not contain a valid ${name} list.`);
  return value;
}

async function providerJson(url: string, init: RequestInit, signal?: AbortSignal): Promise<Record<string, unknown>> {
  try {
    const response = await fetch(url, { ...init, signal: withTimeout(signal) });
    if (response.status === 401 || response.status === 403) throw new VerificationProviderError("MISSING_CREDENTIAL", "Verification provider credentials were rejected.");
    if (response.status === 429) throw new VerificationProviderError("QUOTA_EXHAUSTED", "Verification provider quota was exhausted.");
    if (!response.ok) throw new VerificationProviderError("PROVIDER_FAILURE", `Verification provider returned HTTP ${response.status}.`);
    const body: unknown = await response.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new VerificationProviderError("INVALID_RESPONSE", "Verification provider returned an invalid JSON object.");
    return body as Record<string, unknown>;
  } catch (error) {
    if (error instanceof VerificationProviderError) throw error;
    if (error instanceof DOMException && error.name === "TimeoutError") throw new VerificationProviderError("TIMEOUT", "Verification provider timed out.");
    throw new VerificationProviderError("PROVIDER_FAILURE", "Verification provider request failed.");
  }
}

export class GoogleFactCheckProvider implements FactCheckProvider {
  private readonly apiKey: string;
  constructor(apiKey: string) { this.apiKey = apiKey; }
  async search(claim: string, options: { signal?: AbortSignal; limit?: number } = {}): Promise<SearchResult[]> {
    const url = new URL("https://factchecktools.googleapis.com/v1alpha1/claims:search");
    url.searchParams.set("query", claim.slice(0, 240));
    url.searchParams.set("pageSize", String(Math.min(10, Math.max(1, options.limit ?? 3))));
    url.searchParams.set("key", this.apiKey);
    const body = await providerJson(url.toString(), { method: "GET", headers: { accept: "application/json" } }, options.signal);
    // Google may omit an empty repeated field in its JSON response.
    if (Object.keys(body).length === 0) return [];
    return assertArray(body.claims, "claims").flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const claimRecord = item as Record<string, unknown>;
      const matchedClaim = safeString(claimRecord.text, 500);
      return assertArray(claimRecord.claimReview, "claimReview").flatMap((review) => {
        if (!review || typeof review !== "object") return [];
        const record = review as Record<string, unknown>;
        const publisher = record.publisher && typeof record.publisher === "object" ? safeString((record.publisher as Record<string, unknown>).name) : undefined;
        const reviewUrl = safeString(record.url, 2_000);
        if (!reviewUrl || !matchedClaim) return [];
        return [{ url: reviewUrl, publisher, title: safeString(record.title), publishedAt: safeString(record.reviewDate), matchedClaim, reviewRating: safeString(record.textualRating) }];
      });
    });
  }
}

export class BraveSearchProvider implements SearchProvider {
  private readonly apiKey: string;
  constructor(apiKey: string) { this.apiKey = apiKey; }
  async search(query: string, options: { signal?: AbortSignal; limit?: number } = {}): Promise<SearchResult[]> {
    const url = new URL("https://api.search.brave.com/res/v1/web/search");
    url.searchParams.set("q", query.slice(0, 240));
    url.searchParams.set("count", String(Math.min(10, Math.max(1, options.limit ?? 3))));
    const body = await providerJson(url.toString(), { method: "GET", headers: { accept: "application/json", "x-subscription-token": this.apiKey } }, options.signal);
    const web = body.web;
    if (!web || typeof web !== "object") throw new VerificationProviderError("INVALID_RESPONSE", "Brave response did not contain web results.");
    return assertArray((web as Record<string, unknown>).results, "results").flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const record = item as Record<string, unknown>; const resultUrl = safeString(record.url, 2_000);
      return resultUrl ? [{ url: resultUrl, title: safeString(record.title), snippet: safeString(record.description) }] : [];
    });
  }
}

export function createVerificationProviders(): { search?: SearchProvider; factCheck?: FactCheckProvider } {
  const providers: { search?: SearchProvider; factCheck?: FactCheckProvider } = {};
  const googleKey = process.env.GOOGLE_FACT_CHECK_API_KEY?.trim();
  if (googleKey) providers.factCheck = new GoogleFactCheckProvider(googleKey);
  const braveKey = process.env.BRAVE_SEARCH_API_KEY?.trim();
  if (process.env.TRUSTSHIELD_BRAVE_ENABLED === "true" && braveKey) providers.search = new BraveSearchProvider(braveKey);
  // Activation is restricted to the explicitly authorized preview branch.
  if (process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_GIT_COMMIT_REF === 'feature/v1.1-verification' && process.env.TRUSTSHIELD_WIKIPEDIA_ENABLED === 'true' && !providers.search) providers.search = new WikipediaSearchProvider();
  return providers;
}

export type VerificationConfiguration = { enabled: boolean; ready: boolean; missing: string[]; warnings: string[] };
export function inspectVerificationConfiguration(env: NodeJS.ProcessEnv = process.env): VerificationConfiguration {
  const enabled = env.TRUSTSHIELD_VERIFICATION_ENABLED === "true";
  const missing: string[] = []; const warnings: string[] = [];
  if (!env.GROQ_API_KEY?.trim()) missing.push("GROQ_API_KEY");
  if (!env.GOOGLE_FACT_CHECK_API_KEY?.trim() && !(env.TRUSTSHIELD_BRAVE_ENABLED === "true" && env.BRAVE_SEARCH_API_KEY?.trim())) missing.push("GOOGLE_FACT_CHECK_API_KEY or enabled Brave credentials");
  if (enabled && env.VERIFICATION_BUDGET_ATOMIC !== "true") missing.push("VERIFICATION_BUDGET_ATOMIC=true");
  if (enabled && !env.TRUSTSHIELD_REDIS_NAMESPACE?.trim()) missing.push("TRUSTSHIELD_REDIS_NAMESPACE");
  if (enabled && (!env.UPSTASH_REDIS_REST_URL?.trim() || !env.UPSTASH_REDIS_REST_TOKEN?.trim())) missing.push("UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN");
  if (env.TRUSTSHIELD_BRAVE_ENABLED === "true" && !env.BRAVE_SEARCH_API_KEY?.trim()) warnings.push("Brave is enabled but its credential is missing; only Google can be used.");
  return { enabled, ready: enabled && missing.length === 0, missing, warnings };
}
