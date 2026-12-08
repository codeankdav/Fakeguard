import test from "node:test";
import assert from "node:assert/strict";
import { adjudicateEvidence, extractFactualClaims, deduplicateSearchResults, hasAtomicVerificationBudget, isExactClaimMatch, InMemoryVerificationBudget, isVerificationEnabled, sanitizeSearchQuery, verifyClaims } from "./verification.service.ts";
import { inspectVerificationConfiguration } from "./providers.ts";
import { BraveSearchProvider, GoogleFactCheckProvider, createVerificationProviders } from "./providers.ts";

test("privacy-safe search queries remove URLs, email addresses, and private identifiers", () => {
  const query = sanitizeSearchQuery("Private user:abc123 email person@example.com https://private.example/doc says the moon is made of glass");
  assert.doesNotMatch(query, /abc123|person@example|https?:/);
  assert.match(query, /moon is made of glass/);
});

test("claim extraction is bounded and rejects malformed claim entries", async () => {
  const client = { chat: { completions: { create: async () => ({ choices: [{ message: { content: JSON.stringify({ claims: [
    { text: "The agency published the report.", type: "factual" },
    { text: "This is satire.", type: "satire" },
    { text: "Opinion", type: "opinion" },
    { text: "Too many", type: "factual" },
  ] }) } }] }) } } };
  const claims = await extractFactualClaims("untrusted source", client, { maxClaims: 3 });
  assert.equal(claims.length, 3);
  assert.ok(claims.every((claim) => claim.id.length > 10));
});

test("deduplication preserves distinct publishers and drops repeated URLs", () => {
  const results = deduplicateSearchResults([
    { url: "https://example.com/a", publisher: "Example" },
    { url: "https://example.com/a", publisher: "Example" },
    { url: "https://other.example/a", publisher: "Other" },
  ], 10);
  assert.equal(results.length, 2);
});

test("exact claim matching rejects contextual and temporal mismatches", () => {
  assert.equal(isExactClaimMatch("Agency published report in 2026", { url: "https://fact.example/a", matchedClaim: "Agency published report in 2026" }), true);
  assert.equal(isExactClaimMatch("Agency published report in 2026", { url: "https://fact.example/a", matchedClaim: "Agency published report in 2024" }), false);
  assert.equal(isExactClaimMatch("Agency published report", { url: "https://fact.example/a" }), false);
});

test("Google and Brave adapters strictly validate mocked responses", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: string | URL | Request) => {
    const url = String(input);
    if (url.includes("factchecktools")) return new Response(JSON.stringify({ claims: [{ text: "Agency published report in 2026", claimReview: [{ publisher: { name: "Fact Desk" }, url: "https://fact.example/review", title: "Review", reviewDate: "2026-01-02", textualRating: "True" }] }] }), { status: 200 });
    return new Response(JSON.stringify({ web: { results: [{ url: "https://search.example/story", title: "Story", description: "Snippet only" }] } }), { status: 200 });
  };
  try {
    const fact = await new GoogleFactCheckProvider("synthetic-key").search("Agency published report in 2026");
    const search = await new BraveSearchProvider("synthetic-key").search("Agency published report in 2026");
    assert.equal(fact[0]?.matchedClaim, "Agency published report in 2026");
    assert.equal(search[0]?.snippet, "Snippet only");
  } finally { globalThis.fetch = originalFetch; }
});

test("provider factory keeps Brave disabled and does not leak missing credentials", () => {
  const oldGoogle = process.env.GOOGLE_FACT_CHECK_API_KEY; const oldBrave = process.env.BRAVE_SEARCH_API_KEY; const oldEnabled = process.env.TRUSTSHIELD_BRAVE_ENABLED;
  delete process.env.GOOGLE_FACT_CHECK_API_KEY; process.env.BRAVE_SEARCH_API_KEY = "synthetic"; delete process.env.TRUSTSHIELD_BRAVE_ENABLED;
  assert.deepEqual(createVerificationProviders(), {});
  if (oldGoogle === undefined) delete process.env.GOOGLE_FACT_CHECK_API_KEY; else process.env.GOOGLE_FACT_CHECK_API_KEY = oldGoogle;
  if (oldBrave === undefined) delete process.env.BRAVE_SEARCH_API_KEY; else process.env.BRAVE_SEARCH_API_KEY = oldBrave;
  if (oldEnabled === undefined) delete process.env.TRUSTSHIELD_BRAVE_ENABLED; else process.env.TRUSTSHIELD_BRAVE_ENABLED = oldEnabled;
});

test("global verification budget blocks calls before providers are invoked", async () => {
  process.env.TRUSTSHIELD_VERIFICATION_ENABLED = "true";
  const budget = new InMemoryVerificationBudget({ search: 0, fact_check: 0, evidence: 0 });
  let calls = 0;
  const result = await verifyClaims([{ id: "claim-1", text: "A factual claim", type: "factual" }], { search: { search: async () => { calls += 1; return []; } } }, { globalBudget: budget });
  assert.equal(calls, 0); assert.equal(result.status, "insufficient_evidence");
  delete process.env.TRUSTSHIELD_VERIFICATION_ENABLED;
});

test("live verification refuses non-atomic default budgets", async () => {
  process.env.TRUSTSHIELD_VERIFICATION_ENABLED = "true";
  delete process.env.VERIFICATION_BUDGET_ATOMIC;
  assert.equal(hasAtomicVerificationBudget(), false);
  const result = await verifyClaims([{ id: "claim-1", text: "A factual claim", type: "factual" }], { search: { search: async () => [] } });
  assert.equal(result.status, "unavailable");
  delete process.env.TRUSTSHIELD_VERIFICATION_ENABLED;
});

test("adjudication rejects forged citation IDs and mismatched passages", async () => {
  const claims = [{ id: "claim-1", text: "Agency published a report", type: "factual" as const }];
  const evidence = [
    { id: "evidence-1", claimId: "claim-1", sourceUrl: "https://one.example/report", publisher: "One", retrievedPassage: "Agency published a report.", retrievedAt: "2026-01-02T00:00:00Z", status: "retrieved" as const, independentSourceKey: "one.example|one" },
    { id: "evidence-2", claimId: "claim-1", sourceUrl: "https://two.example/report", publisher: "Two", retrievedPassage: "Agency published a report.", retrievedAt: "2026-01-02T00:00:00Z", status: "retrieved" as const, independentSourceKey: "two.example|two" },
  ];
  const client = { chat: { completions: { create: async () => ({ choices: [{ message: { content: JSON.stringify({ assessments: [{ claimId: "claim-1", outcome: "supported", citationIds: ["forged-id"], rationale: "invented" }] }) } }] }) } } };
  const result = await adjudicateEvidence(claims, evidence, client);
  assert.equal(result.assessments[0]?.outcome, "insufficient_evidence");
  assert.deepEqual(result.assessments[0]?.citationIds, []);
});

test("adjudication preserves mixed outcomes without confidence percentages", async () => {
  const claims = [{ id: "claim-1", text: "Agency published a report", type: "factual" as const }];
  const evidence = [{ id: "evidence-1", claimId: "claim-1", sourceUrl: "https://one.example/report", retrievedPassage: "Agency published a report.", retrievedAt: "2026-01-02T00:00:00Z", status: "retrieved" as const, independentSourceKey: "one.example|one" }];
  const client = { chat: { completions: { create: async () => ({ choices: [{ message: { content: JSON.stringify({ assessments: [{ claimId: "claim-1", outcome: "mixed", citationIds: ["evidence-1"], rationale: "Sources disagree." }] }) } }] }) } } };
  const result = await adjudicateEvidence(claims, evidence, client);
  assert.equal(result.assessments[0]?.outcome, "mixed");
  assert.equal(result.summary.text.includes("%"), false);
});

test("verification is unavailable by default and never converts evidence into a verified verdict", async () => {
  const original = process.env.TRUSTSHIELD_VERIFICATION_ENABLED;
  delete process.env.TRUSTSHIELD_VERIFICATION_ENABLED;
  assert.equal(isVerificationEnabled(), false);
  const result = await verifyClaims([{ id: "claim-1", text: "A factual claim", type: "factual" }], {});
  assert.equal(result.enabled, false);
  assert.equal(result.status, "unavailable");
  if (original === undefined) delete process.env.TRUSTSHIELD_VERIFICATION_ENABLED;
  else process.env.TRUSTSHIELD_VERIFICATION_ENABLED = original;
});

test("verification configuration fails closed without atomic budget and provider credentials", () => {
  const result = inspectVerificationConfiguration({ TRUSTSHIELD_VERIFICATION_ENABLED: "true" });
  assert.equal(result.ready, false);
  assert.ok(result.missing.includes("GROQ_API_KEY"));
  assert.ok(result.missing.includes("VERIFICATION_BUDGET_ATOMIC=true"));
});

test("mocked providers produce typed evidence records and an explicit insufficient state", async () => {
  process.env.TRUSTSHIELD_VERIFICATION_ENABLED = "true";
  const result = await verifyClaims([{ id: "claim-1", text: "A factual claim", type: "factual" }], {
    search: { search: async () => [{ url: "https://source.example/article", publisher: "Source", title: "Report" }] },
    factCheck: { search: async () => [] },
  }, {
    maxEvidenceFetches: 1,
    globalBudget: new InMemoryVerificationBudget(),
    fetchText: async (url) => ({ url, contentType: "text/html", body: "<article><p>Retrieved public passage supporting the claim.</p></article>" }),
  });
  assert.equal(result.status, "insufficient_evidence");
  assert.equal(result.evidence[0]?.status, "retrieved");
  assert.match(result.evidence[0]?.id ?? "", /^[0-9a-f-]{20,}$/);
  delete process.env.TRUSTSHIELD_VERIFICATION_ENABLED;
});
