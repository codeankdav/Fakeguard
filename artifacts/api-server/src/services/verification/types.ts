export type ClaimType = "factual" | "unsupported" | "opinion" | "satire" | "non_factual";
export type EvidenceStatus = "retrieved" | "unavailable" | "insufficient" | "rejected";

export interface FactualClaim {
  id: string;
  text: string;
  type: ClaimType;
  searchQuery?: string;
  sourceStart?: number;
  sourceEnd?: number;
}

export interface EvidenceRecord {
  id: string;
  claimId: string;
  sourceUrl: string;
  publisher?: string;
  title?: string;
  publishedAt?: string;
  retrievedPassage: string | null;
  retrievedAt: string;
  status: EvidenceStatus;
  independentSourceKey?: string;
  error?: string;
}

export interface SearchResult {
  url: string;
  publisher?: string;
  title?: string;
  publishedAt?: string;
  snippet?: string;
  matchedClaim?: string;
  context?: string;
  reviewRating?: string;
  // Public reference discovery signal, never evidence or a verdict.
  authorityHint?: "nasa";
}

export class VerificationProviderError extends Error {
  readonly code: "MISSING_CREDENTIAL" | "INVALID_RESPONSE" | "QUOTA_EXHAUSTED" | "TIMEOUT" | "PROVIDER_FAILURE";
  constructor(code: VerificationProviderError["code"], message: string) { super(message); this.name = "VerificationProviderError"; this.code = code; }
}

export interface SearchProvider {
  search(query: string, options?: { signal?: AbortSignal; limit?: number; claimText?: string; excludePublisher?: string }): Promise<SearchResult[]>;
  searchAuthority?(query: string, options?: { signal?: AbortSignal; claimText?: string; excludePublisher?: string }): Promise<SearchResult[]>;
  searchSubject?(query: string, options?: {signal?: AbortSignal; claimText?: string; excludePublisher?: string}): Promise<SearchResult[]>;
}

export interface FactCheckProvider {
  search(claim: string, options?: { signal?: AbortSignal; limit?: number }): Promise<SearchResult[]>;
}

export interface VerificationOptions {
  signal?: AbortSignal;
  maxClaims?: number;
  submittedUrl?: string;
  maxSearches?: number;
  maxEvidenceFetches?: number;
  concurrency?: number;
  timeoutMs?: number;
  fetchText?: (url: string, signal?: AbortSignal) => Promise<{ url: string; contentType: string; body: string }>;
  globalBudget?: RequestBudget;
  investigationId?: string;
  tokenCost?: number;
}

export interface RequestBudget {
  reserve(kind: "extraction" | "search" | "fact_check" | "evidence" | "adjudication", investigationId: string, tokens: number): Promise<boolean>;
}

export interface VerificationResult {
  enabled: boolean;
  claims: FactualClaim[];
  evidence: EvidenceRecord[];
  status: "verified" | "contradicted" | "insufficient_evidence" | "unavailable";
  limitation: string;
  assessments?: ClaimAssessment[];
  summary?: VerificationSummary;
}

export type ClaimAssessmentOutcome = "supported" | "contradicted" | "mixed" | "insufficient_evidence" | "unavailable";
export interface ClaimAssessment { claimId: string; outcome: ClaimAssessmentOutcome; citationIds: string[]; rationale: string; }
export interface VerificationSummary { schemaVersion: "1.0"; status: ClaimAssessmentOutcome; counts: Record<ClaimAssessmentOutcome, number>; text: string; }
