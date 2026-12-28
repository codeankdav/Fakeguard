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
    fetchText: async (url) => ({ url, contentType: "text/html", body: `<article><p>${"Retrieved public passage discussing the claim. ".repeat(5)}</p><p>${"Further context from the published report. ".repeat(5)}</p></article>` }),
  });
  assert.equal(result.status, "insufficient_evidence");
  assert.equal(result.evidence[0]?.status, "retrieved");
  assert.match(result.evidence[0]?.id ?? "", /^[0-9a-f-]{20,}$/);
  delete process.env.TRUSTSHIELD_VERIFICATION_ENABLED;
});

test("adjudication regression matrix rejects duplicate-source and fabricated-evidence conclusions", async () => {
  const claims = [{id:"c",text:"The observatory measured 12 signals.",type:"factual" as const}];
  const base = {claimId:"c",retrievedPassage:"The observatory measured 12 signals.",retrievedAt:"2026-01-01T00:00:00Z",status:"retrieved" as const};
  const first = {...base,id:"a",sourceUrl:"https://one.example/report",independentSourceKey:"invented-1"};
  const second = {...base,id:"b",sourceUrl:"https://two.example/report",independentSourceKey:"invented-2"};
  const cases = [
    {name:"distinct hosts",outcome:"supported",evidence:[first,second],ids:["a","b"],expected:"supported"},
    {name:"same host, different publisher labels",outcome:"supported",evidence:[first,{...second,sourceUrl:"https://www.one.example/other",publisher:"Different"}],ids:["a","b"],expected:"insufficient_evidence"},
    {name:"same organization on distinct subdomains",outcome:"supported",evidence:[{...first,sourceUrl:"https://science.example.gov/report"},{...second,sourceUrl:"https://blog.example.gov/other"}],ids:["a","b"],expected:"insufficient_evidence"},
    {name:"forged mixed citation",outcome:"mixed",evidence:[first,second],ids:["invented"],expected:"insufficient_evidence"},
    {name:"wrong claim citation",outcome:"mixed",evidence:[{...first,claimId:"other"}],ids:["a"],expected:"insufficient_evidence"},
    {name:"unavailable passage",outcome:"contradicted",evidence:[first,{...second,retrievedPassage:null}],ids:["a","b"],expected:"insufficient_evidence"},
    {name:"future publication",outcome:"supported",evidence:[first,{...second,publishedAt:"2999-01-01"}],ids:["a","b"],expected:"insufficient_evidence"},
  ];
  for(const scenario of cases){
    const client={chat:{completions:{create:async()=>({choices:[{message:{content:JSON.stringify({assessments:[{claimId:"c",outcome:scenario.outcome,citationIds:scenario.ids,rationale:"Definitely proven."}]})}}]})}}};
    const result=await adjudicateEvidence(claims,scenario.evidence,client);
    assert.equal(result.assessments[0].outcome,scenario.expected,scenario.name);
    if(scenario.expected==="insufficient_evidence"){
      assert.deepEqual(result.assessments[0].citationIds,[],scenario.name);
      assert.doesNotMatch(result.assessments[0].rationale,/Definitely proven/,scenario.name);
    }
  }
  const empty=await adjudicateEvidence(claims,[],{chat:{completions:{create:async()=>{throw new Error("must not call model");}}}});
  assert.equal(empty.summary.counts.insufficient_evidence,1);
  assert.equal(empty.summary.status,"insufficient_evidence");
});


test("blocked evidence pages are never accepted as retrieved corroboration", async () => {
  process.env.TRUSTSHIELD_VERIFICATION_ENABLED = "true";
  try {
    const result = await verifyClaims([{id:"blocked",text:"Earth is flat",type:"factual"}], {search:{search:async()=>[{url:"https://blocked.example/report"}]}}, {globalBudget:new InMemoryVerificationBudget(),fetchText:async url=>({url,contentType:"text/html",body:"<html><body><p>Please sign in to continue and subscribe to read this article.</p></body></html>"})});
    assert.equal(result.evidence[0].status,"unavailable");
    assert.equal(result.evidence[0].retrievedPassage,null);
  } finally { delete process.env.TRUSTSHIELD_VERIFICATION_ENABLED; }
});

test('opposed decisive subclaims summarize as mixed', async () => {
  const claims = [{id:'a',text:'First factual statement',type:'factual' as const},{id:'b',text:'Second factual statement',type:'factual' as const}];
  const evidence = claims.flatMap(claim => ['one.example','two.example'].map((domain,index) => ({id:`${claim.id}${index}`,claimId:claim.id,sourceUrl:`https://${domain}/record`,retrievedAt:new Date().toISOString(),retrievedPassage:'Source passage fixture.',status:'retrieved' as const,independentSourceKey:domain})));
  const client={chat:{completions:{create:async()=>({choices:[{message:{content:JSON.stringify({assessments:[{claimId:'a',outcome:'supported',citationIds:['a0','a1'],rationale:'First claim supported.'},{claimId:'b',outcome:'contradicted',citationIds:['b0','b1'],rationale:'Second claim contradicted.'}]})}}]})}}};
  const result=await adjudicateEvidence(claims,evidence,client);
  assert.equal(result.summary.status,'mixed');
  assert.equal(result.summary.counts.supported,1);
  assert.equal(result.summary.counts.contradicted,1);
});

test("URL verification excludes its submitted publisher and prioritizes distinct publishers", async () => {
  const previous = process.env.TRUSTSHIELD_VERIFICATION_ENABLED;
  process.env.TRUSTSHIELD_VERIFICATION_ENABLED = "true";
  try {
    const result = await verifyClaims([{id:"c",text:"The probe reached the station.",type:"factual"}],{search:{search:async()=>[
      {url:"https://source.example/story"},{url:"https://other.example/a"},{url:"https://other.example/b"},{url:"https://third.example/story"}
    ]}},{submittedUrl:"https://source.example/story",globalBudget:new InMemoryVerificationBudget(),fetchText:async url=>({url,contentType:"text/plain",body:"The probe reached the station."})});
    assert.ok(!result.evidence.some(item=>item.sourceUrl.includes("source.example")));
    assert.ok(result.evidence.some(item=>item.sourceUrl.includes("third.example")));
  } finally { if(previous===undefined)delete process.env.TRUSTSHIELD_VERIFICATION_ENABLED;else process.env.TRUSTSHIELD_VERIFICATION_ENABLED=previous; }
});

test("single-source context is cited only for an explicit insufficient-evidence assessment", async () => {
  const claims=[{id:"c",text:"The probe arrived.",type:"factual" as const}];
  const evidence=[{id:"e",claimId:"c",sourceUrl:"https://agency.example/report",retrievedPassage:"The probe arrived.",retrievedAt:new Date().toISOString(),status:"retrieved" as const}];
  const client={chat:{completions:{create:async()=>({choices:[{message:{content:JSON.stringify({assessments:[{claimId:"c",outcome:"insufficient_evidence",citationIds:["e"],rationale:"One source describes arrival."}]})}}]})}}};
  const result=await adjudicateEvidence(claims,evidence,client);assert.equal(result.assessments[0].outcome,"insufficient_evidence");assert.deepEqual(result.assessments[0].citationIds,["e"]);
});

test("opposite validated premise and conclusion assessments produce a mixed claim outcome", async () => {
 const claim={id:"c",text:"The river crosses two regions, so it is the longest river in the country.",type:"factual" as const};
 const evidence=[{id:"a",claimId:"c",sourceUrl:"https://one.example/report",retrievedPassage:"The river crosses two areas but is not the longest.",retrievedAt:new Date().toISOString(),status:"retrieved" as const}];
 const client={chat:{completions:{create:async()=>({choices:[{message:{content:JSON.stringify({assessments:[{claimId:"c",outcome:"contradicted",citationIds:["a"],premiseOutcome:"supported",conclusionOutcome:"contradicted",premiseCitationIds:["a"],conclusionCitationIds:["a"],rationale:"The true premise leads to a false conclusion."}]})}}]})}}};
 const result=await adjudicateEvidence([claim],evidence,client);assert.equal(result.summary.status,"mixed");assert.deepEqual(result.assessments[0].citationIds,["a"]);
});
