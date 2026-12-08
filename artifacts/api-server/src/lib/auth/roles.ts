import { clerkClient } from "@clerk/express";

export type AppRole = "user" | "admin";

const ROLE_CACHE_TTL_MS = 30_000;
const MAX_ROLE_CACHE_ENTRIES = 1_000;
const roleCache = new Map<string, { role: AppRole; expiresAt: number }>();

export interface ClerkUserFetcher {
  getUser: (userId: string) => Promise<{ publicMetadata?: Record<string, unknown> }>;
}

/**
 * Resolves the trusted application role from Clerk's server-controlled publicMetadata.
 * Never trusts client-supplied headers, query params, body fields, or unsafeMetadata.
 * Fails closed: any missing, malformed, or failed lookup never grants admin.
 */
export async function resolveTrustedRole(
  userId: string,
  options: {
    fetcher?: ClerkUserFetcher;
    bypassCache?: boolean;
    failClosedOnError?: boolean;
  } = {},
): Promise<AppRole> {
  if (!userId) {
    throw new Error("Authenticated userId is required.");
  }

  if (!options.bypassCache) {
    const cached = roleCache.get(userId);
    if (cached && Date.now() < cached.expiresAt) {
      return cached.role;
    }
  }

  const fetcher = options.fetcher ?? clerkClient.users;
  try {
    const user = await fetcher.getUser(userId);
    const rawRole = user?.publicMetadata?.role;
    const role: AppRole = rawRole === "admin" ? "admin" : "user";
    if (roleCache.size >= MAX_ROLE_CACHE_ENTRIES) {
      const oldestKey = roleCache.keys().next().value;
      if (oldestKey !== undefined) roleCache.delete(oldestKey);
    }
    roleCache.set(userId, { role, expiresAt: Date.now() + ROLE_CACHE_TTL_MS });
    return role;
  } catch (err) {
    if (options.failClosedOnError) {
      throw err;
    }
    return "user";
  }
}

export function clearRoleCache(userId?: string): void {
  if (userId) roleCache.delete(userId);
  else roleCache.clear();
}
