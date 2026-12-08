import test from "node:test";
import assert from "node:assert/strict";
import { clearRoleCache, resolveTrustedRole } from "./roles.ts";
import { hasPermission } from "./permissions.ts";
import { requireAdmin } from "../../middlewares/require-admin.ts";
import { requirePermission } from "../../middlewares/require-permission.ts";

function responseRecorder() {
  const result: { statusCode: number; body?: unknown } = { statusCode: 200 };
  return { result, status(code: number) { result.statusCode = code; return this; }, json(body: unknown) { result.body = body; return this; } };
}

test("administrator role is read only from Clerk public metadata", async () => {
  clearRoleCache();
  const admin = await resolveTrustedRole("user_admin_test", { bypassCache: true, fetcher: { getUser: async () => ({ publicMetadata: { role: "admin" } }) } });
  const user = await resolveTrustedRole("user_untrusted_test", { bypassCache: true, fetcher: { getUser: async () => ({ publicMetadata: { unsafeMetadata: { role: "admin" } } }) } });
  assert.equal(admin, "admin");
  assert.equal(user, "user");
});

test("role lookup failures do not grant administrator access", async () => {
  clearRoleCache();
  await assert.rejects(resolveTrustedRole("user_failed_test", { bypassCache: true, failClosedOnError: true, fetcher: { getUser: async () => { throw new Error("provider failure"); } } }));
  assert.equal(hasPermission("user", "admin:metrics"), false);
  assert.equal(hasPermission("user", "admin:audit"), false);
  assert.equal(hasPermission("admin", "admin:metrics"), true);
  assert.equal(hasPermission("admin", "admin:audit"), true);
});

test("server admin middleware denies missing and non-admin identities", async () => {
  clearRoleCache();
  await resolveTrustedRole("test_non_admin", { fetcher: { getUser: async () => ({ publicMetadata: { role: "user" } }) } });
  await resolveTrustedRole("test_admin", { fetcher: { getUser: async () => ({ publicMetadata: { role: "admin" } }) } });
  const unauthenticated = responseRecorder();
  let unauthenticatedNext = false;
  await requireAdmin({} as never, unauthenticated as never, () => { unauthenticatedNext = true; });
  assert.equal(unauthenticated.result.statusCode, 401);
  assert.equal(unauthenticatedNext, false);

  const nonAdmin = responseRecorder();
  let nonAdminNext = false;
  await requireAdmin({ userId: "test_non_admin" } as never, nonAdmin as never, () => { nonAdminNext = true; });
  assert.equal(nonAdmin.result.statusCode, 403);
  assert.equal(nonAdminNext, false);

  const admin = responseRecorder();
  let adminNext = false;
  await requirePermission("admin:audit")({ userId: "test_admin" } as never, admin as never, () => { adminNext = true; });
  assert.equal(adminNext, true);
});
