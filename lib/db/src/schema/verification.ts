import { pgTable, uuid, integer, text, timestamp } from "drizzle-orm/pg-core";

export const verificationResults = pgTable("verification_results", {
  id: uuid("id").primaryKey(),
  articleId: integer("article_id").notNull(),
  userId: text("user_id"),
  schemaVersion: text("schema_version").notNull(),
  status: text("status").notNull(),
  summaryText: text("summary_text").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const verificationClaims = pgTable("verification_claims", {
  id: uuid("id").primaryKey(),
  resultId: uuid("result_id").notNull(),
  claimText: text("claim_text").notNull(),
  claimType: text("claim_type").notNull(),
  outcome: text("outcome").notNull(),
  rationale: text("rationale").notNull(),
  sourceStart: integer("source_start"),
  sourceEnd: integer("source_end"),
});

export const verificationEvidence = pgTable("verification_evidence", {
  id: uuid("id").primaryKey(),
  resultId: uuid("result_id").notNull(),
  claimId: uuid("claim_id"),
  sourceUrl: text("source_url").notNull(),
  publisher: text("publisher"),
  title: text("title"),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  retrievedPassage: text("retrieved_passage"),
  retrievedAt: timestamp("retrieved_at", { withTimezone: true }).notNull(),
  status: text("status").notNull(),
  independentSourceKey: text("independent_source_key"),
  error: text("error"),
});

export const verificationCitations = pgTable("verification_citations", {
  id: uuid("id").primaryKey(),
  resultId: uuid("result_id").notNull(),
  claimId: uuid("claim_id").notNull(),
  evidenceId: uuid("evidence_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
