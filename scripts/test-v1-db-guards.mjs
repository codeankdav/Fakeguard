import assert from "node:assert/strict";
import test from "node:test";
import { V1_DATABASE_IDENTITY, V1_1_PREVIEW_DATABASE_IDENTITY, migrationIdentityForTarget, validateClientTls, validateDatabaseUrl, validateServerIdentity, verifyMigrationLedger } from "../lib/db/migration-guards.mjs";

const goodUrl = `postgresql://${V1_DATABASE_IDENTITY.role}:not-a-real-secret@${V1_DATABASE_IDENTITY.hostname}/${V1_DATABASE_IDENTITY.database}?sslmode=verify-full`;
const previewUrl = `postgresql://${V1_1_PREVIEW_DATABASE_IDENTITY.role}:not-a-real-secret@${V1_1_PREVIEW_DATABASE_IDENTITY.hostname}/${V1_1_PREVIEW_DATABASE_IDENTITY.database}?sslmode=verify-full`;

test("selects both reviewed migration identities explicitly", () => {
  assert.deepEqual(migrationIdentityForTarget("v1"), V1_DATABASE_IDENTITY);
  assert.deepEqual(migrationIdentityForTarget("v1_1_preview"), V1_1_PREVIEW_DATABASE_IDENTITY);
  assert.throws(() => migrationIdentityForTarget("unknown"), /Unknown/);
  assert.deepEqual(validateDatabaseUrl(previewUrl, V1_1_PREVIEW_DATABASE_IDENTITY), { ...V1_1_PREVIEW_DATABASE_IDENTITY, sslmode: "verify-full" });
  assert.throws(() => validateDatabaseUrl(goodUrl, V1_1_PREVIEW_DATABASE_IDENTITY), /hostname/);
});

test("accepts only the pinned V1 Neon hostname, database, and role", () => {
  assert.deepEqual(validateDatabaseUrl(goodUrl), { ...V1_DATABASE_IDENTITY, sslmode: "verify-full" });
});

test("rejects an unexpected hostname", () => {
  assert.throws(() => validateDatabaseUrl(goodUrl.replace(V1_DATABASE_IDENTITY.hostname, "other.neon.tech")), /hostname/);
});

test("rejects an unexpected database", () => {
  assert.throws(() => validateDatabaseUrl(goodUrl.replace(`/${V1_DATABASE_IDENTITY.database}?`, "/postgres?")), /database/);
});

test("rejects an unexpected owner role", () => {
  assert.throws(() => validateDatabaseUrl(goodUrl.replace(V1_DATABASE_IDENTITY.role, "postgres")), /role/);
});

test("rejects non-PostgreSQL schemes and missing URLs", () => {
  assert.throws(() => validateDatabaseUrl("https://example.invalid"), /scheme/);
  assert.throws(() => validateDatabaseUrl(""), /required/);
});

test("requires DATABASE_URL_UNPOOLED even when the application URL exists", () => {
  const env = { DATABASE_URL: goodUrl };
  assert.throws(() => validateDatabaseUrl(env.DATABASE_URL_UNPOOLED), /DATABASE_URL_UNPOOLED is required/);
});

test("rejects missing direct database credentials", () => {
  const noPassword = `postgresql://${V1_DATABASE_IDENTITY.role}@${V1_DATABASE_IDENTITY.hostname}/${V1_DATABASE_IDENTITY.database}?sslmode=verify-full`;
  assert.throws(() => validateDatabaseUrl(noPassword), /direct database credentials/);
});

test("requires sslmode=verify-full", () => {
  assert.throws(() => validateDatabaseUrl(goodUrl.replace("verify-full", "require")), /sslmode=verify-full/);
  assert.throws(() => validateDatabaseUrl(`${goodUrl}&sslmode=require`), /sslmode=verify-full/);
});

test("rejects the current pooled hostname", () => {
  const pooledUrl = goodUrl.replace(V1_DATABASE_IDENTITY.hostname, V1_DATABASE_IDENTITY.hostname.replace(".c-5", "-pooler.c-5"));
  assert.throws(() => validateDatabaseUrl(pooledUrl), /direct V1 Neon endpoint/);
});

test("rejects identity overrides hidden in URL query parameters", () => {
  assert.throws(() => validateDatabaseUrl(`${goodUrl}&host=other.neon.tech`), /may not override/);
});

test("requires the server-reported database and role", () => {
  assert.doesNotThrow(() => validateServerIdentity({
    current_database: V1_DATABASE_IDENTITY.database,
    current_user: V1_DATABASE_IDENTITY.role,
  }));
  assert.throws(() => validateServerIdentity({ current_database: "postgres", current_user: V1_DATABASE_IDENTITY.role }), /database/);
  assert.throws(() => validateServerIdentity({ current_database: V1_DATABASE_IDENTITY.database, current_user: "postgres" }), /role/);
});

test("requires encrypted and authorized client TLS for the pinned hostname", () => {
  const validSocket = { encrypted: true, authorized: true, authorizationError: null, servername: V1_DATABASE_IDENTITY.hostname };
  assert.doesNotThrow(() => validateClientTls(validSocket));
  assert.throws(() => validateClientTls({ ...validSocket, encrypted: false }), /not encrypted/);
  assert.throws(() => validateClientTls({ ...validSocket, authorized: false }), /authorization failed/);
  assert.throws(() => validateClientTls({ ...validSocket, authorizationError: "CERT_INVALID" }), /authorization failed/);
  assert.throws(() => validateClientTls({ ...validSocket, servername: "wrong.example" }), /hostname/);
});

test("accepts matching migration checksums and rejects drift or unknown migrations", () => {
  const migrations = [{ name: "0001_initial.sql", checksum: "sha256-a" }];
  assert.deepEqual([...verifyMigrationLedger([{ name: "0001_initial.sql", checksum: "sha256-a" }], migrations)], ["0001_initial.sql"]);
  assert.throws(() => verifyMigrationLedger([{ name: "0001_initial.sql", checksum: "sha256-b" }], migrations), /checksum mismatch/);
  assert.throws(() => verifyMigrationLedger([{ name: "0002_unknown.sql", checksum: "sha256-c" }], migrations), /unknown migration/);
});
