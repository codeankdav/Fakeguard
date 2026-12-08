import {
  pgTable,
  uuid,
  text,
  jsonb,
  timestamp,
  index,
  check,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const AUDIT_OUTCOMES = ["success", "denied", "failed"] as const;
export type AuditOutcome = (typeof AUDIT_OUTCOMES)[number];

export const adminAuditLogsTable = pgTable(
  "admin_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    actorUserId: text("actor_user_id"),
    action: text("action").notNull(),
    targetType: text("target_type"),
    targetId: text("target_id"),
    outcome: text("outcome").$type<AuditOutcome>().notNull(),
    requestId: text("request_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("admin_audit_logs_created_idx").on(table.createdAt),
    index("admin_audit_logs_actor_created_idx").on(table.actorUserId, table.createdAt),
    index("admin_audit_logs_action_created_idx").on(table.action, table.createdAt),
    check(
      "admin_audit_logs_outcome_chk",
      sql`${table.outcome} in ('success', 'denied', 'failed')`,
    ),
    check(
      "admin_audit_logs_actor_on_success_chk",
      sql`${table.outcome} <> 'success' or ${table.actorUserId} is not null`,
    ),
  ],
);

export type AdminAuditLog = typeof adminAuditLogsTable.$inferSelect;
export type NewAdminAuditLog = typeof adminAuditLogsTable.$inferInsert;
