import test from "node:test";
import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { EventEmitter } from "node:events";
import type http from "node:http";
import {
  analyzeTextWithLLM,
  mapLLMResultToUnifiedResult,
} from "./text-inference.service.ts";
import {
  analyzeUrlWithLLM,
} from "./url-inference.service.ts";
import { SafeFetchError } from "../../lib/safe-fetch.ts";

function mockClientWithContent(content: string, model = "gpt-4o-mini") {
  return {
    chat: {
      completions: {
        create: async () => ({
          model,
          choices: [{ message: { content } }],
        }),
      },
    },
  };
}

test("analyzeTextWithLLM parses valid structured JSON and maps to uncalibrated result", async () => {
  const client = mockClientWithContent(
    JSON.stringify({
      title: "Test Article",
      verdict: "real",
      confidenceScore: 0.85,
      explanation: "Supported by primary sources.",
      evidence: ["Official report cited"],
      redFlags: [],
      positiveIndicators: ["Primary source"],
    }),
  );

  const normalized = await analyzeTextWithLLM("Valid article text content here.", { client });
  assert.equal(normalized.verdict, "real");
  assert.equal(normalized.confidenceScore, 0.85);

  const unified = mapLLMResultToUnifiedResult("ana-1", "job-1", "text", normalized);
  assert.equal(unified.outcome, "supported");
  assert.equal(unified.rawScore, 0.85);
  assert.equal(unified.scoreType, "llm_uncalibrated");
  assert.equal(unified.calibratedProbability, null);
  assert.ok(unified.limitations.length > 0);
});

test("analyzeTextWithLLM rejects empty, oversized, malformed JSON, invalid verdict, and invalid confidence", async () => {
  const client = mockClientWithContent("{}");
  await assert.rejects(() => analyzeTextWithLLM("   ", { client }), /empty/);
  await assert.rejects(() => analyzeTextWithLLM("a".repeat(12_001), { client }), /12000/);

  await assert.rejects(
    () =>
      analyzeTextWithLLM("Valid text", {
        client: mockClientWithContent("not-json"),
      }),
    /malformed JSON/,
  );

  await assert.rejects(
    () =>
      analyzeTextWithLLM("Valid text", {
        client: mockClientWithContent(
          JSON.stringify({ verdict: "bogus", confidenceScore: 0.5, explanation: "ok" }),
        ),
      }),
    /invalid verdict/,
  );

  await assert.rejects(
    () =>
      analyzeTextWithLLM("Valid text", {
        client: mockClientWithContent(
          JSON.stringify({ verdict: "real", confidenceScore: 1.5, explanation: "ok" }),
        ),
      }),
    /invalid confidence/,
  );
});

test("analyzeUrlWithLLM enforces SSRF protection and extracts text before LLM inference", async () => {
  await assert.rejects(
    () => analyzeUrlWithLLM("http://127.0.0.1/secret"),
    (err: any) => err instanceof SafeFetchError && err.code === "BLOCKED_DESTINATION",
  );

  const mockHttp = ((_url: any, _opts: any, cb: any) => {
    const req = new EventEmitter() as any;
    req.destroy = () => {};
    req.end = () => {
      const res = new PassThrough() as any;
      res.statusCode = 200;
      res.headers = { "content-type": "text/html" };
      cb(res);
      res.end("<html><body><p>This is a sufficiently long article body for credibility testing in Phase 2D.</p></body></html>");
    };
    return req;
  }) as unknown as typeof http.request;

  const result = await analyzeUrlWithLLM("https://example.com/news", {
    fetchOptions: {
      lookupFn: async () => [{ address: "93.184.216.34", family: 4 }],
      httpsRequestFn: mockHttp,
    },
    client: mockClientWithContent(
      JSON.stringify({
        verdict: "uncertain",
        confidenceScore: 0.5,
        explanation: "Needs further verification.",
      }),
    ),
  });

  assert.equal(result.verdict, "uncertain");
});
