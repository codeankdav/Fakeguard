-- 0003_admin_audit_logs.sql
-- Additive administrative audit-log table.

CREATE TABLE IF NOT EXISTS "admin_audit_logs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "actor_user_id" text,
  "action" text NOT NULL,
  "target_type" text,
  "target_id" text,
  "outcome" text NOT NULL CHECK ("outcome" IN ('success', 'denied', 'failed')),
  "request_id" text,
  "metadata" jsonb DEFAULT '{}'::jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "admin_audit_logs_actor_on_success_chk" CHECK ("outcome" <> 'success' OR "actor_user_id" IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS "admin_audit_logs_created_idx" ON "admin_audit_logs" ("created_at");
CREATE INDEX IF NOT EXISTS "admin_audit_logs_actor_created_idx" ON "admin_audit_logs" ("actor_user_id", "created_at");
CREATE INDEX IF NOT EXISTS "admin_audit_logs_action_created_idx" ON "admin_audit_logs" ("action", "created_at");
