import { createHash } from "node:crypto";
import { Router } from "express";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, pool, articlesTable, adminAuditLogsTable } from "@workspace/db";
import { requireAuth, type AuthenticatedRequest } from "../middlewares/require-auth";
import { requireAdmin } from "../middlewares/require-admin";
import { requirePermission } from "../middlewares/require-permission";
import { resolveTrustedRole } from "../lib/auth/roles";
import { recordAdminAuditEvent } from "../services/admin-audit.service";
import { probeClerk, probeGroq, probeUpstash } from "../services/admin-health-probes";
import { getVerificationUsage } from "../services/verification/operational";

import { previewDatabaseTarget, verificationConfigurationChecks, verificationTables } from "../services/verification/readiness";

const router = Router();
router.use(requireAuth, requireAdmin);
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
function dateRange(req: import("express").Request) {
  const toRaw = typeof req.query.to === "string" ? req.query.to : new Date().toISOString().slice(0, 10);
  const fromRaw = typeof req.query.from === "string" ? req.query.from : new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
  if (!datePattern.test(fromRaw) || !datePattern.test(toRaw)) return null;
  const from = new Date(`${fromRaw}T00:00:00.000Z`);
  const to = new Date(`${toRaw}T00:00:00.000Z`);
  if (!Number.isFinite(from.valueOf()) || !Number.isFinite(to.valueOf()) || from.toISOString().slice(0, 10) !== fromRaw || to.toISOString().slice(0, 10) !== toRaw || from > to || to.valueOf() - from.valueOf() > 366 * 86400000) return null;
  to.setUTCDate(to.getUTCDate() + 1);
  return { from: `${fromRaw} 00:00:00`, to: `${to.toISOString().slice(0, 10)} 00:00:00`, fromDay: fromRaw, toDay: new Date(to.valueOf() - 86400000).toISOString().slice(0, 10) };
}
function pagination(req: import("express").Request) {
  const rawLimit = Number(req.query.limit ?? 20);
  const rawOffset = Number(req.query.offset ?? 0);
  if (!Number.isInteger(rawLimit) || rawLimit < 1 || !Number.isInteger(rawOffset) || rawOffset < 0) return null;
  return { limit: Math.min(100, rawLimit), offset: rawOffset };
}
function userRef(userId: string) { return `USR-${createHash("sha256").update(userId).digest("hex").slice(0, 10).toUpperCase()}`; }

router.get("/overview", requirePermission("admin:metrics"), async (req, res) => {
  const actorUserId = (req as AuthenticatedRequest).userId;
  try {
    const [reports] = await db.select({ count: sql<number>`count(*)::int`, users: sql<number>`count(distinct ${articlesTable.userId})::int`, latestAt: sql<string | null>`to_char(max(${articlesTable.analyzedAt}), 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`, text: sql<number>`count(*) filter (where ${articlesTable.url} is null)::int`, url: sql<number>`count(*) filter (where ${articlesTable.url} is not null)::int` }).from(articlesTable);
    await recordAdminAuditEvent({ actorUserId, action: "admin.overview.read", outcome: "success" });
    res.setHeader("Cache-Control", "private, no-store");
    return res.json({ totalInvestigations: reports?.count ?? 0, usersWithInvestigations: reports?.users ?? 0, latestInvestigationAt: reports?.latestAt ?? null, textInvestigations: reports?.text ?? 0, urlInvestigations: reports?.url ?? 0, capabilities: { text: "enabled", url: "enabled", image: "disabled", audio: "disabled", video: "disabled" } });
  } catch {
    return res.status(503).json({ code: "SERVICE_UNAVAILABLE", message: "Administrator metrics are unavailable." });
  }
});

router.get("/activity", requirePermission("admin:metrics"), async (req, res) => {
  const range = dateRange(req);
  if (!range) return res.status(400).json({ code: "INVALID_DATE_RANGE", message: "Use valid dates spanning no more than 366 days." });
  try {
    // analyzed_at is a timestamp without time zone in the verified V1 schema.
    // Compare and group its UTC calendar representation without session-TZ conversion.
    const utcDay = sql`date_trunc('day', ${articlesTable.analyzedAt})`;
    const rows = await db.select({ day: sql<string>`to_char(${utcDay}, 'YYYY-MM-DD')`, investigations: sql<number>`count(*)::int`, textInvestigations: sql<number>`count(*) filter (where ${articlesTable.url} is null)::int`, urlInvestigations: sql<number>`count(*) filter (where ${articlesTable.url} is not null)::int` }).from(articlesTable).where(and(sql`${articlesTable.analyzedAt} >= ${range.from}::timestamp`, sql`${articlesTable.analyzedAt} < ${range.to}::timestamp`)).groupBy(utcDay).orderBy(utcDay);
    await recordAdminAuditEvent({ actorUserId: (req as AuthenticatedRequest).userId, action: "admin.activity.read", outcome: "success", metadata: { from: String(req.query.from ?? "default"), to: String(req.query.to ?? "default") } });
    res.setHeader("Cache-Control", "private, no-store");
    return res.json({ items: rows, from: range.fromDay, to: range.toDay });
  } catch {
    return res.status(503).json({ code: "SERVICE_UNAVAILABLE", message: "Investigation activity is unavailable." });
  }
});

router.get("/users", requirePermission("admin:metrics"), async (req, res) => {
  const page = pagination(req);
  const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 32).toUpperCase() : "";
  if (!page) return res.status(400).json({ code: "INVALID_PAGINATION", message: "Pagination values are invalid." });
  try {
    const grouped = await db.select({ userId: articlesTable.userId, investigations: sql<number>`count(*)::int`, lastSeen: sql<string>`to_char(max(${articlesTable.analyzedAt}), 'YYYY-MM-DD"T"HH24:MI:SS"Z"')` }).from(articlesTable).where(sql`${articlesTable.userId} is not null`).groupBy(articlesTable.userId).orderBy(desc(sql`max(${articlesTable.analyzedAt})`)).limit(500);
    const withRefs = grouped.filter((row): row is typeof row & { userId: string } => Boolean(row.userId)).map((row) => ({ userRef: userRef(row.userId), investigations: row.investigations, lastSeen: row.lastSeen, userId: row.userId }));
    const matching = search ? withRefs.filter((row) => row.userRef.includes(search)) : withRefs;
    const items = await Promise.all(matching.slice(page.offset, page.offset + page.limit).map(async ({ userId, ...row }) => {
      let role = "unavailable";
      try { role = await resolveTrustedRole(userId, { failClosedOnError: true }); } catch { /* role state remains unavailable */ }
      return { ...row, role };
    }));
    await recordAdminAuditEvent({ actorUserId: (req as AuthenticatedRequest).userId, action: "admin.users.list", outcome: "success", metadata: { limit: page.limit, offset: page.offset } });
    res.setHeader("Cache-Control", "private, no-store");
    return res.json({ items, limit: page.limit, offset: page.offset, total: matching.length, capped: grouped.length === 500 });
  } catch {
    return res.status(503).json({ code: "SERVICE_UNAVAILABLE", message: "User directory is unavailable." });
  }
});

router.get("/system-health", requirePermission("admin:metrics"), async (req, res) => {
  let database = "unavailable";
  try { await db.execute(sql`select 1`); database = "healthy"; } catch { /* no connection details returned */ }
  const [clerk, groq, redis] = await Promise.all([probeClerk(), probeGroq((reason, statusCode) => {
    req.log?.warn({ event: "provider.health_probe_failed", provider: "groq", reason, ...(statusCode ? { statusCode } : {}) }, "Provider health probe failed");
  }), probeUpstash()]);
  const rawModel = process.env.GROQ_MODEL?.trim() ?? "";
  const model = /^[A-Za-z0-9._/-]{1,120}$/.test(rawModel) ? rawModel : null;
  try {
    await recordAdminAuditEvent({ actorUserId: (req as AuthenticatedRequest).userId, action: "admin.system_health.read", outcome: "success" });
  } catch {
    return res.status(503).json({ code: "SERVICE_UNAVAILABLE", message: "Administrator audit logging is unavailable." });
  }
  res.setHeader("Cache-Control", "private, no-store");
  return res.json({ api: "healthy", neon: database, clerk, groq, model, redis, requestLatency: "available_in_platform_logs", inferenceMetrics: "available_in_platform_logs", failureTelemetry: "available_in_platform_logs", rateLimitUsage: "available_in_platform_logs", resourceUsage: "unavailable", text: "enabled", url: "enabled", image: "disabled", audio: "disabled", video: "disabled" });
});

router.get("/verification-usage", requirePermission("admin:metrics"), async (req, res) => {
  await recordAdminAuditEvent({ actorUserId: (req as AuthenticatedRequest).userId, action: "admin.verification_usage.read", outcome: "success" });
  res.setHeader("Cache-Control", "private, no-store");
  const readiness: Record<string, string> = verificationConfigurationChecks();
  if (process.env.VERCEL_ENV === "preview" && previewDatabaseTarget(process.env.DATABASE_URL)) {
    let client;
    try {
      client = await pool.connect();
      const socket = (client as any).connection?.stream;
      if (!socket?.encrypted || !socket.authorized || socket.authorizationError || socket.servername !== new URL(process.env.DATABASE_URL!).hostname) throw new Error("TLS not verified");
      const identity = (await client.query("select current_database() as database, current_user as role")).rows[0];
      if (identity.database !== "neondb" || identity.role !== "neondb_owner") throw new Error("Identity mismatch");
      readiness.databaseIdentityAndTls = "passed";
      const rows = (await client.query("select table_name from information_schema.tables where table_schema='public' and table_name=ANY($1)", [verificationTables])).rows;
      const missing = verificationTables.filter(name => !rows.some(row => row.table_name === name));
      readiness.verificationTables = missing.length ? `Missing: ${missing.join(", ")}` : "all four present";
    } catch { readiness.databaseIdentityAndTls = "unavailable; activation blocked"; }
    finally { client?.release(); }
  }
  return res.json({ readiness, enabled: process.env.TRUSTSHIELD_VERIFICATION_ENABLED === "true", metrics: getVerificationUsage(), estimatedCostUsd: null, note: "Measured provider usage and cost are unavailable until live providers are activated." });
});

router.get("/audit-logs", requirePermission("admin:audit"), async (req, res) => {
  const page = pagination(req);
  if (!page) return res.status(400).json({ code: "INVALID_PAGINATION", message: "Pagination values are invalid." });
  const search = typeof req.query.search === "string" ? req.query.search.trim().slice(0, 80).toLowerCase() : "";
  const outcome = typeof req.query.outcome === "string" ? req.query.outcome : undefined;
  if (outcome && !["success", "denied", "failed"].includes(outcome)) return res.status(400).json({ code: "INVALID_FILTER", message: "Invalid audit outcome filter." });
  try {
    const where = outcome ? eq(adminAuditLogsTable.outcome, outcome as "success" | "denied" | "failed") : undefined;
    const rows = await db.select({ actorUserId: adminAuditLogsTable.actorUserId, action: adminAuditLogsTable.action, targetType: adminAuditLogsTable.targetType, outcome: adminAuditLogsTable.outcome, createdAt: adminAuditLogsTable.createdAt }).from(adminAuditLogsTable).where(where).orderBy(desc(adminAuditLogsTable.createdAt)).limit(Math.min(500, page.offset + page.limit + (search ? 100 : 0))).offset(search ? 0 : page.offset);
    const safeRows = rows.map(({ actorUserId, ...row }) => ({ ...row, actorRef: actorUserId ? userRef(actorUserId) : "system" }));
    const matching = search ? safeRows.filter((row) => `${row.action} ${row.targetType ?? ""} ${row.outcome} ${row.actorRef}`.toLowerCase().includes(search)) : safeRows;
    const items = search ? matching.slice(page.offset, page.offset + page.limit) : matching;
    await recordAdminAuditEvent({ actorUserId: (req as AuthenticatedRequest).userId, action: "admin.audit_logs.list", outcome: "success", metadata: { limit: page.limit, offset: page.offset, ...(outcome ? { outcome } : {}) } });
    res.setHeader("Cache-Control", "private, no-store");
    return res.json({ items, limit: page.limit, offset: page.offset, total: search ? matching.length : null, capped: rows.length === 500 });
  } catch {
    return res.status(503).json({ code: "SERVICE_UNAVAILABLE", message: "Audit records are unavailable." });
  }
});

export default router;
