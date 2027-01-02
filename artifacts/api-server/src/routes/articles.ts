import { Router } from "express";
import { getAuth } from "@clerk/express";
import { db, articlesTable, verificationResults } from "@workspace/db";
import { eq, desc, and, inArray } from "drizzle-orm";
import {
  ListArticlesQueryParams,
  AnalyzeArticleBody,
  GetArticleParams,
  DeleteArticleParams,
} from "@workspace/api-zod";
import { SafeFetchError } from "../lib/safe-fetch";
import { createRateLimitStore } from "../lib/rate-limit";
import { analyzeTextWithLLM } from "../services/inference/text-inference.service";
import { createGroqClient } from "../services/inference/text-inference.service";
import { isVerificationEnabled } from "../services/verification/verification.service";
import { createVerificationProviders } from "../services/verification/providers";
import { getVerificationForOwner, persistVerificationResult } from "../services/verification/persistence.service";
import { runVerification } from "../services/verification/run-verification";
import { createVerificationBudget, createVerificationInvestigationId } from "../services/verification/budget";
import { ArticleExtractionError } from "../services/inference/url-html-extraction";
import {
  extractArticleSourceFromUrl,
} from "../services/inference/url-inference.service";

const router = Router();
const rateLimitStore = createRateLimitStore();
const MAX_ARTICLE_CHARS = 12000;
const MAX_URL_CHARS = 2048;

function requireAuth(req: any, res: any, next: any) {
  const auth = getAuth(req);
  const userId = auth?.userId;
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  req.userId = userId;
  next();
}

// GET /api/articles
router.get("/", requireAuth, async (req: any, res) => {
  const parsed = ListArticlesQueryParams.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid query params" });
  }
  const { verdict, limit = 20, offset = 0 } = parsed.data;

  const conditions = [eq(articlesTable.userId, req.userId)];
  if (verdict) {
    conditions.push(eq(articlesTable.verdict, verdict));
  }

  const articles = await db
    .select()
    .from(articlesTable)
    .where(and(...conditions))
    .orderBy(desc(articlesTable.createdAt))
    .limit(limit ?? 20)
    .offset(offset ?? 0);

  if (process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "feature/v1.1-verification" && isVerificationEnabled() && articles.length) {
    const summaries = await db.select({articleId: verificationResults.articleId, status: verificationResults.status})
      .from(verificationResults).where(and(eq(verificationResults.userId, req.userId), inArray(verificationResults.articleId, articles.map(article => article.id))))
      .orderBy(desc(verificationResults.createdAt));
    const statuses = new Map<number, string>();
    for (const summary of summaries) if (!statuses.has(summary.articleId)) statuses.set(summary.articleId, summary.status);
    return res.json(articles.map(article => ({...article, verificationStatus: statuses.get(article.id) ?? "unavailable"})));
  }
  return res.json(articles);
});

// POST /api/articles (analyze)
router.post("/", requireAuth, async (req: any, res) => {
  if (!req.is("application/json")) {
    return res.status(415).json({ error: "Content-Type must be application/json" });
  }

  const parsed = AnalyzeArticleBody.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "Invalid request body" });
  }

  const { url, content, title } = parsed.data;

  if (Boolean(url) === Boolean(content)) {
    return res.status(400).json({ error: "Provide exactly one of url or content" });
  }

  if (url && url.length > MAX_URL_CHARS) {
    return res.status(400).json({ error: "URL exceeds maximum allowed length" });
  }

  if (content && content.length > MAX_ARTICLE_CHARS) {
    return res.status(400).json({
      error: `Article text exceeds maximum allowed length of ${MAX_ARTICLE_CHARS} characters`,
    });
  }

  if (!rateLimitStore) {
    return res.status(503).json({
      error: "Analysis service is temporarily unavailable.",
      code: "RATE_LIMIT_UNAVAILABLE",
    });
  }

  const isDev = process.env.NODE_ENV !== "production";
  const minuteMax = isDev ? Number(process.env.LOCAL_DEV_RATE_LIMIT_PER_MIN || 30) : 5;
  const dailyMax = isDev ? Number(process.env.LOCAL_DEV_RATE_LIMIT_PER_DAY || 300) : 50;

  try {
    const minuteLimit = await rateLimitStore.incrementAndCheck(
      `rl:analyze:min:${req.userId}`,
      60_000,
      minuteMax,
    );
    if (!minuteLimit.allowed) {
      req.log?.warn({ event: "rate_limit.denied", window: "minute", status: 429 }, "Analysis rate limit denied");
      res.setHeader("Retry-After", String(minuteLimit.retryAfterSec));
      return res.status(429).json({
        error: `Rate limit exceeded. Please wait ${minuteLimit.retryAfterSec}s before submitting another analysis.`,
        code: "RATE_LIMIT_EXCEEDED",
        retryAfterSec: minuteLimit.retryAfterSec,
      });
    }

    const dailyLimit = await rateLimitStore.incrementAndCheck(
      `rl:analyze:day:${req.userId}`,
      86_400_000,
      dailyMax,
    );
    if (!dailyLimit.allowed) {
      req.log?.warn({ event: "rate_limit.denied", window: "day", status: 429 }, "Analysis rate limit denied");
      res.setHeader("Retry-After", String(dailyLimit.retryAfterSec));
      return res.status(429).json({
        error: "Daily analysis quota exceeded. Please try again tomorrow.",
        code: "DAILY_QUOTA_EXCEEDED",
        retryAfterSec: dailyLimit.retryAfterSec,
      });
    }
  } catch {
    return res.status(503).json({
      error: "Analysis service is temporarily unavailable.",
      code: "RATE_LIMIT_UNAVAILABLE",
    });
  }

  let textToAnalyze = content;
  let extractedTitle: string | undefined;
  let finalSourceUrl = url ?? undefined;
  try {
    if (!textToAnalyze && url) {
      const source = await extractArticleSourceFromUrl(url);
      textToAnalyze = source.text;
      extractedTitle = source.title;
      finalSourceUrl = source.finalUrl;
    }
  } catch (err: any) {
    if (err instanceof ArticleExtractionError) {
      return res.status(422).json({
        error: err.message,
        code: err.code,
        stage: "extraction",
      });
    }
    const safeMessage =
      err instanceof SafeFetchError
        ? err.message
        : "Unable to fetch article URL. Try pasting the article text instead.";
    return res.status(400).json({
      error: safeMessage,
      code: err instanceof SafeFetchError ? err.code : "URL_RETRIEVAL_FAILED",
      stage: "retrieval",
    });
  }

  if (!textToAnalyze) {
    return res.status(400).json({ error: "Either url or content is required" });
  }

  let analysis: any;
  let verification: any = {
    schemaVersion: "1.0",
    enabled: false,
    status: "unavailable",
    claims: [],
    evidence: [],
    assessments: [],
    summary: { schemaVersion: "1.0", status: "unavailable", counts: { supported: 0, contradicted: 0, mixed: 0, insufficient_evidence: 0, unavailable: 0 }, text: "Live verification is disabled by feature flag." },
  };
  const evidenceFirstPreview = isVerificationEnabled() && process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "feature/v1.1-verification";
  const inferenceStartedAt = Date.now();
  if (!evidenceFirstPreview) try {
    analysis = await analyzeTextWithLLM(textToAnalyze, {
      url: url ?? undefined,
      title: title ?? undefined,
    });
    req.log?.info({ event: "inference.completed", durationMs: Date.now() - inferenceStartedAt, status: 200, provider: "groq" }, "Text inference completed");
  } catch (err: any) {
    const status = err?.status ?? err?.response?.status;
    req.log?.error({ event: "inference.failed", durationMs: Date.now() - inferenceStartedAt, status: Number.isInteger(status) ? status : null, provider: "groq" }, "Text inference failed");
    if (status === 429) {
      return res.status(429).json({
        error: "Inference provider quota exceeded. Please try again later.",
        code: "ANALYSIS_QUOTA_EXCEEDED",
        stage: "inference",
      });
    }
    if (status === 401) {
      return res.status(401).json({
        error: "Inference provider authentication failed. Contact the service administrator.",
        code: "ANALYSIS_AUTH_FAILED",
        stage: "inference",
      });
    }
    if (err?.name === "TimeoutError" || err?.name === "AbortError") {
      return res.status(504).json({
        error: "The inference provider timed out. Try a shorter article again later.",
        code: "ANALYSIS_PROVIDER_TIMEOUT",
        stage: "inference",
      });
    }
    if (status === 400) {
      return res.status(502).json({
        error: "The inference provider rejected the structured analysis request.",
        code: "ANALYSIS_PROVIDER_INVALID_REQUEST",
        stage: "inference",
      });
    }
    return res.status(502).json({
      error: "AI analysis failed. Please try again later.",
      code: "ANALYSIS_FAILED",
      stage: "inference",
    });
  }

  if (isVerificationEnabled()) {
    try {
      const verificationKey = process.env.GROQ_API_KEY?.trim();
      const verificationBudget = createVerificationBudget();
      verification = verificationKey && verificationBudget
        ? await runVerification(textToAnalyze, createGroqClient(verificationKey), verificationBudget, createVerificationProviders(), createVerificationInvestigationId(), {submittedUrl: finalSourceUrl, sourceTitle: extractedTitle})
        : { ...verification, enabled: true, summary: { ...verification.summary, text: "Verification is enabled but its provider credential or atomic budget is unavailable." } };
    } catch {
      verification = { ...verification, enabled: true, summary: { ...verification.summary, text: "Verification configuration is incomplete. No source search was performed." } };
    }
  }

  // On the authorized preview, use the evidence workflow as the report source.
  // The legacy database verdict and score are compatibility fields, not claim judgments.
  if (evidenceFirstPreview) {
    analysis = {
      title: extractedTitle ?? verification.claims[0]?.text ?? textToAnalyze.slice(0, 120),
      verdict: "uncertain",
      confidenceScore: 0,
      explanation: verification.summary.text,
      evidence: [], redFlags: [], positiveIndicators: [],
    };
  }

  const [article] = await db
    .insert(articlesTable)
    .values({
      userId: req.userId,
      title: title ?? analysis.title ?? null,
      url: url ?? null,
      content: textToAnalyze,
      verdict: analysis.verdict,
      confidenceScore: analysis.confidenceScore,
      explanation: analysis.explanation,
      evidence: analysis.evidence ?? [],
      redFlags: analysis.redFlags ?? [],
      positiveIndicators: analysis.positiveIndicators ?? [],
    })
    .returning();

  if (verification.enabled) {
    try {
      const persistedId = await persistVerificationResult({ articleId: article.id, userId: req.userId, claims: verification.claims, evidence: verification.evidence, assessments: verification.assessments, summary: verification.summary });
      verification = { ...verification, resultId: persistedId };
    } catch (error) {
      req.log?.warn({ event: "verification.persistence_failed", reason: error instanceof Error ? error.name : "unknown" }, "Verification persistence unavailable");
      verification = { ...verification, status: "unavailable", summary: { ...verification.summary, status: "unavailable", text: "Verification completed but could not be persisted." } };
    }
  }

  return res.status(201).json({ ...article, verification });
});

router.get("/:id/verification", requireAuth, async (req: any, res) => {
  const parsed = GetArticleParams.safeParse({ id: Number(req.params.id) });
  if (!parsed.success) return res.status(400).json({ error: "Invalid id" });
  const article = await db.select({ id: articlesTable.id }).from(articlesTable).where(and(eq(articlesTable.id, parsed.data.id), eq(articlesTable.userId, req.userId))).then((rows) => rows[0]);
  if (!article) return res.status(404).json({ error: "Not found" });
  const verification = await getVerificationForOwner(article.id, req.userId);
  if (!verification) return res.status(404).json({ code: "VERIFICATION_NOT_FOUND", error: "No persisted verification result is available for this article." });
  return res.json({ schemaVersion: "1.0", verification });
});

// Public report sharing is disabled for the V1 release boundary.
router.get("/shared/:shareToken", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  return res.status(410).json({ code: "CAPABILITY_DISABLED", message: "Public report sharing is not available." });
});

// GET /api/articles/:id
router.get("/:id", requireAuth, async (req: any, res) => {
  const parsed = GetArticleParams.safeParse({ id: Number(req.params.id) });
  if (!parsed.success) return res.status(400).json({ error: "Invalid id" });

  const article = await db
    .select()
    .from(articlesTable)
    .where(and(eq(articlesTable.id, parsed.data.id), eq(articlesTable.userId, req.userId)))
    .then((rows) => rows[0]);

  if (!article) return res.status(404).json({ error: "Not found" });
  return res.json(article);
});

// DELETE /api/articles/:id
router.delete("/:id", requireAuth, async (req: any, res) => {
  const parsed = DeleteArticleParams.safeParse({ id: Number(req.params.id) });
  if (!parsed.success) return res.status(400).json({ error: "Invalid id" });

  const existing = await db
    .select()
    .from(articlesTable)
    .where(and(eq(articlesTable.id, parsed.data.id), eq(articlesTable.userId, req.userId)))
    .then((rows) => rows[0]);

  if (!existing) return res.status(404).json({ error: "Not found" });

  await db.delete(articlesTable).where(eq(articlesTable.id, parsed.data.id));
  return res.status(204).send();
});

// POST /api/articles/:id/share
router.post("/:id/share", requireAuth, async (req: any, res) => {
  res.setHeader("Cache-Control", "no-store");
  return res.status(410).json({ code: "CAPABILITY_DISABLED", message: "Public report sharing is not available." });
});

export default router;
