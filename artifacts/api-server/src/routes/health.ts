import { Router, type IRouter } from "express";
import { HealthCheckResponse } from "@workspace/api-zod";
import { db } from "@workspace/db";
import { sql } from "drizzle-orm";

const router: IRouter = Router();

router.get("/healthz", (_req, res) => {
  const data = HealthCheckResponse.parse({ status: "ok" });
  res.json(data);
});

router.get("/readyz", async (_req, res) => {
  const inferenceConfigured = process.env.LLM_PROVIDER === "groq" && Boolean(process.env.GROQ_API_KEY?.trim() && process.env.GROQ_MODEL?.trim());
  const rateLimitConfigured = Boolean(process.env.UPSTASH_REDIS_REST_URL?.trim() && process.env.UPSTASH_REDIS_REST_TOKEN?.trim());
  try {
    await db.execute(sql`SELECT 1`);
  } catch {
    return res.status(503).json({ status: "not_ready", database: "unavailable" });
  }
  if (process.env.NODE_ENV === "production" && (!inferenceConfigured || !rateLimitConfigured)) {
    return res.status(503).json({ status: "not_ready", database: "available", inference: inferenceConfigured ? "configured" : "missing", rateLimit: rateLimitConfigured ? "configured" : "missing" });
  }
  return res.json({ status: "ready", capabilities: ["text", "url"] });
});

export default router;
