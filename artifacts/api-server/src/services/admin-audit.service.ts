import { db, adminAuditLogsTable, type AuditOutcome } from "@workspace/db";

const ALLOWED_METADATA_KEYS = new Set([
  "limit",
  "offset",
  "status",
  "jobType",
  "action",
  "outcome",
  "endpoint",
]);
const MAX_METADATA_BYTES = 2048;

export function sanitizeAuditMetadata(
  raw?: Record<string, unknown>,
): Record<string, unknown> {
  if (!raw || typeof raw !== "object") return {};
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!ALLOWED_METADATA_KEYS.has(key)) continue;
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      clean[key] = value;
    }
  }
  const serialized = JSON.stringify(clean);
  if (serialized.length > MAX_METADATA_BYTES) {
    return { truncated: true };
  }
  return clean;
}

export async function recordAdminAuditEvent(params: {
  actorUserId: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  outcome: AuditOutcome;
  requestId?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const sanitized = sanitizeAuditMetadata(params.metadata);
  await db.insert(adminAuditLogsTable).values({
    actorUserId: params.actorUserId,
    action: params.action,
    targetType: params.targetType ?? null,
    targetId: params.targetId ?? null,
    outcome: params.outcome,
    requestId: params.requestId ?? null,
    metadata: sanitized,
  });
}
