import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { verifyMigrationLedger, validateDatabaseUrl } from "./migration-guards.mjs";

test("verification migration is additive, constrained, and cascade-safe", async () => {
  const sql = await readFile(new URL("./migrations/0004_verification_records.sql", import.meta.url), "utf8");
  for (const table of ["verification_results", "verification_claims", "verification_evidence", "verification_citations"]) assert.match(sql, new RegExp(`CREATE TABLE IF NOT EXISTS [\\\"]?${table}`));
  assert.match(sql, /REFERENCES "articles"\("id"\) ON DELETE CASCADE/);
  assert.match(sql, /UNIQUE \("article_id"\)/);
  assert.match(sql, /CHECK \("status" IN/);
  assert.doesNotMatch(sql, /DROP\s+TABLE|TRUNCATE|ALTER\s+TABLE\s+articles\s+DROP/i);
});

test("migration ledger rejects drift and database guard rejects non-isolated identities", () => {
  const migrations = [{ name: "0004_verification_records.sql", checksum: createHash("sha256").update("fixture").digest("hex") }];
  assert.throws(() => verifyMigrationLedger([{ name: migrations[0].name, checksum: "wrong" }], migrations), /checksum mismatch/);
  assert.throws(() => validateDatabaseUrl("postgresql://role:password@db.example/other?sslmode=require"), /sslmode=verify-full/);
});
