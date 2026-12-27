import type { CorsOptions } from "cors";

const DEFAULT_DEV_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:3000",
];

/**
 * Parses and validates allowed CORS origins from ALLOWED_ORIGINS env var
 * plus safe defaults. Rejects malformed entries and wildcards.
 */
export function parseAllowedOrigins(
  envValue = process.env.ALLOWED_ORIGINS,
  nodeEnv = process.env.NODE_ENV,
  deploymentEnv: Partial<Pick<NodeJS.ProcessEnv, "VERCEL" | "VERCEL_ENV" | "VERCEL_URL" | "VERCEL_BRANCH_URL">> = process.env,
): Set<string> {
  const allowed = new Set<string>();

  if (nodeEnv !== "production") {
    for (const devOrigin of DEFAULT_DEV_ORIGINS) {
      allowed.add(devOrigin);
    }
  }

  if (envValue) {
    for (const raw of envValue.split(",")) {
      const trimmed = raw.trim();
      if (!trimmed || trimmed === "*") continue;
      try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === "http:" || parsed.protocol === "https:") {
          allowed.add(parsed.origin);
        }
      } catch {
        // Ignore malformed origin entries
      }
    }
  }

  if (nodeEnv === "production" && process.env.PUBLIC_APP_URL) {
    try {
      const publicOrigin = new URL(process.env.PUBLIC_APP_URL);
      if (publicOrigin.protocol === "https:") allowed.add(publicOrigin.origin);
    } catch { /* invalid production configuration is rejected by config validation */ }
  }

  // Vercel supplies exact deployment and Git branch hostnames at runtime.
  // Only preview deployments may extend the explicit allowlist this way.
  if (deploymentEnv.VERCEL === "1" && deploymentEnv.VERCEL_ENV === "preview") {
    for (const hostname of [deploymentEnv.VERCEL_URL, deploymentEnv.VERCEL_BRANCH_URL]) {
      if (hostname && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.vercel\.app$/i.test(hostname)) {
        allowed.add(`https://${hostname.toLowerCase()}`);
      }
    }
  }

  return allowed;
}

/**
 * Builds strict CORS options with credentials enabled and explicit origin allowlist.
 */
export function createCorsOptions(allowedOrigins: Set<string>): CorsOptions {
  return {
    credentials: true,
    methods: ["GET", "POST", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    origin(origin, callback) {
      // Allow same-origin and server-to-server requests without an Origin header
      if (!origin) {
        callback(null, true);
        return;
      }

      try {
        const parsed = new URL(origin);
        if (
          (parsed.protocol === "http:" || parsed.protocol === "https:") &&
          allowedOrigins.has(parsed.origin)
        ) {
          callback(null, true);
          return;
        }
      } catch {
        // Malformed origin
      }

      callback(new Error("Origin not allowed by CORS"));
    },
  };
}

/**
 * Resolves and validates the canonical PUBLIC_APP_URL for generating share links.
 * Never trusts request Host or X-Forwarded-Proto headers.
 */
export function getPublicAppOrigin(
  envValue = process.env.PUBLIC_APP_URL,
  nodeEnv = process.env.NODE_ENV,
): string {
  const raw =
    envValue?.trim() ||
    (nodeEnv === "production" ? "" : "http://localhost:5173");

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error("Invalid PUBLIC_APP_URL configuration.");
  }

  if (nodeEnv === "production" && parsed.protocol !== "https:") {
    throw new Error("PUBLIC_APP_URL must use HTTPS in production.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("PUBLIC_APP_URL must use HTTP or HTTPS.");
  }

  return parsed.origin;
}
