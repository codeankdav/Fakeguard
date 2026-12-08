-- Additive, owner-scoped verification records. Existing V1 article rows are unchanged.
CREATE TABLE IF NOT EXISTS "verification_results" (
  "id" uuid PRIMARY KEY,
  "article_id" integer NOT NULL REFERENCES "articles"("id") ON DELETE CASCADE,
  "user_id" text,
  "schema_version" text NOT NULL,
  "status" text NOT NULL CHECK ("status" IN ('supported', 'contradicted', 'mixed', 'insufficient_evidence', 'unavailable')),
  "summary_text" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "verification_results_article_unique" UNIQUE ("article_id")
);
CREATE TABLE IF NOT EXISTS "verification_claims" (
  "id" uuid PRIMARY KEY,
  "result_id" uuid NOT NULL REFERENCES "verification_results"("id") ON DELETE CASCADE,
  "claim_text" text NOT NULL,
  "claim_type" text NOT NULL CHECK ("claim_type" IN ('factual', 'unsupported', 'opinion', 'satire', 'non_factual')),
  "outcome" text NOT NULL CHECK ("outcome" IN ('supported', 'contradicted', 'mixed', 'insufficient_evidence', 'unavailable')),
  "rationale" text NOT NULL,
  "source_start" integer,
  "source_end" integer
);
CREATE TABLE IF NOT EXISTS "verification_evidence" (
  "id" uuid PRIMARY KEY,
  "result_id" uuid NOT NULL REFERENCES "verification_results"("id") ON DELETE CASCADE,
  "claim_id" uuid REFERENCES "verification_claims"("id") ON DELETE SET NULL,
  "source_url" text NOT NULL,
  "publisher" text,
  "title" text,
  "published_at" timestamp with time zone,
  "retrieved_passage" text,
  "retrieved_at" timestamp with time zone NOT NULL,
  "status" text NOT NULL CHECK ("status" IN ('retrieved', 'unavailable', 'insufficient', 'rejected')),
  "independent_source_key" text,
  "error" text
);
CREATE TABLE IF NOT EXISTS "verification_citations" (
  "id" uuid PRIMARY KEY,
  "result_id" uuid NOT NULL REFERENCES "verification_results"("id") ON DELETE CASCADE,
  "claim_id" uuid NOT NULL REFERENCES "verification_claims"("id") ON DELETE CASCADE,
  "evidence_id" uuid NOT NULL REFERENCES "verification_evidence"("id") ON DELETE CASCADE,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "verification_citations_unique" UNIQUE ("claim_id", "evidence_id")
);
CREATE INDEX IF NOT EXISTS "verification_results_user_created_idx" ON "verification_results" ("user_id", "created_at");
CREATE INDEX IF NOT EXISTS "verification_claims_result_idx" ON "verification_claims" ("result_id");
CREATE INDEX IF NOT EXISTS "verification_evidence_result_idx" ON "verification_evidence" ("result_id");
CREATE INDEX IF NOT EXISTS "verification_evidence_claim_idx" ON "verification_evidence" ("claim_id");
CREATE INDEX IF NOT EXISTS "verification_citations_result_idx" ON "verification_citations" ("result_id");
