import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { migrationIdentityForTarget, validateClientTls, validateDatabaseUrl, validateServerIdentity, verifyMigrationLedger } from "./migration-guards.mjs";

const { Client } = pg;
const here = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.join(here, "migrations");
const managedTables = new Set(["articles", "conversations", "messages", "admin_audit_logs", "verification_results", "verification_claims", "verification_evidence", "verification_citations"]);
const trackingTable = "v1_schema_migrations";
const advisoryLockId = "731804211";
let stage = "argument validation";

function loadRootEnv() {
  if (process.env.TRUSTSHIELD_MIGRATION_TARGET === "v1_1_preview") return;
  if (process.env.DATABASE_URL_UNPOOLED) return;
  const rootEnv = path.resolve(here, "../../.env");
  try {
    process.loadEnvFile(rootEnv);
  } catch {
    // Report the missing DATABASE_URL_UNPOOLED through the normal safe validation path.
  }
}

async function readMigrations() {
  const names = (await readdir(migrationsDir)).filter((name) => /^\d{4}_[a-z0-9_]+\.sql$/.test(name)).sort();
  if (!names.length) throw new Error("No numbered SQL migrations were found.");
  return Promise.all(names.map(async (name) => {
    const sql = await readFile(path.join(migrationsDir, name), "utf8");
    return { name, sql, checksum: createHash("sha256").update(sql).digest("hex") };
  }));
}

async function inspect(client, expectedIdentity) {
  stage = "server database and role identity verification";
  const identity = await client.query(`
    SELECT current_database() AS current_database,
           current_user AS current_user
  `);
  validateServerIdentity(identity.rows[0], expectedIdentity);
  stage = "client TLS encryption, certificate, and hostname verification";
  validateClientTls(client.connection.stream, expectedIdentity);

  stage = "public schema inspection";
  const tables = await client.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);
  const tableNames = tables.rows.map((row) => row.table_name);
  const hasTracking = tableNames.includes(trackingTable);
  let applied = [];
  if (hasTracking) {
    stage = "migration ledger read";
    const result = await client.query(`SELECT name, checksum FROM public.${trackingTable} ORDER BY name`);
    applied = result.rows;
  }
  const unexpected = tableNames.filter((name) => name !== trackingTable && !managedTables.has(name));
  if (unexpected.length) throw new Error(`Unexpected public tables found: ${unexpected.join(", ")}.`);
  return { identity: identity.rows[0], tableNames, hasTracking, applied };
}

async function main() {
  const mode = process.argv[2];
  if (mode !== "--preflight" && mode !== "--apply") {
    throw new Error("Choose exactly one mode: --preflight (read-only) or --apply (mutating).");
  }

  stage = "environment loading";
  loadRootEnv();
  const target = process.env.TRUSTSHIELD_MIGRATION_TARGET || "v1";
  const expectedIdentity = migrationIdentityForTarget(target);
  stage = "database URL identity guard";
  validateDatabaseUrl(process.env.DATABASE_URL_UNPOOLED, expectedIdentity);
  stage = "local migration discovery and checksum calculation";
  const migrations = await readMigrations();
  const url = new URL(process.env.DATABASE_URL_UNPOOLED);
  const client = new Client({
    connectionString: process.env.DATABASE_URL_UNPOOLED,
    ssl: { rejectUnauthorized: true, servername: expectedIdentity.hostname },
    application_name: "trustshield-v1-schema-initializer",
    connectionTimeoutMillis: 10000,
  });

  try {
    stage = "verified TLS database connection";
    await client.connect();
    const state = await inspect(client, expectedIdentity);
    stage = "migration ledger checksum validation";
    const appliedNames = verifyMigrationLedger(state.applied, migrations);
    const pending = migrations.filter((migration) => !appliedNames.has(migration.name));

    if (mode === "--preflight") {
      stage = "read-only preflight result";
      process.stdout.write(JSON.stringify({
        mode: "read-only preflight",
        identity: { hostname: url.hostname, database: state.identity.current_database, role: state.identity.current_user },
        tls: { encrypted: true, certificateAuthorized: true, hostnameValidated: true },
        publicTables: state.tableNames,
        appliedMigrations: state.applied.length,
        pendingMigrations: pending.map(({ name, checksum }) => ({ name, checksum })),
        safeToApply: state.hasTracking || state.tableNames.length === 0,
      }, null, 2) + "\n");
      if (!state.hasTracking && state.tableNames.length) {
        stage = "first-run empty-schema guard";
        throw new Error("First-run migration requires an empty public schema; no changes were made.");
      }
      return;
    }

    try {
      stage = "migration transaction and advisory lock";
      await client.query("BEGIN");
      await client.query(`SELECT pg_advisory_xact_lock(${advisoryLockId})`);
      const lockedState = await inspect(client, expectedIdentity);
      verifyMigrationLedger(lockedState.applied, migrations);
      if (!lockedState.hasTracking && lockedState.tableNames.length) {
        throw new Error("First-run migration requires an empty public schema; no changes were made.");
      }
      await client.query(`
        CREATE TABLE IF NOT EXISTS public.${trackingTable} (
          name text PRIMARY KEY,
          checksum text NOT NULL,
          applied_at timestamptz NOT NULL DEFAULT now()
        )
      `);
      const currentApplied = new Set(lockedState.applied.map((row) => row.name));
      for (const migration of migrations) {
        if (currentApplied.has(migration.name)) continue;
        stage = "migration SQL execution";
        await client.query(migration.sql);
        stage = "migration ledger write";
        await client.query(
          `INSERT INTO public.${trackingTable} (name, checksum) VALUES ($1, $2)`,
          [migration.name, migration.checksum],
        );
      }
      await client.query("COMMIT");
      process.stdout.write(`V1 schema initialized; applied ${migrations.length - currentApplied.size} migration(s).\n`);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    }
  } finally {
    await client.end().catch(() => {});
  }
}

main().catch((error) => {
  // Only a fixed stage label is emitted. Never include exception text, which
  // may contain connection details, SQL, certificate paths, or credentials.
  const safeCodes = new Set([
    "ENOTFOUND", "EAI_AGAIN", "ETIMEDOUT", "ECONNREFUSED", "ECONNRESET",
    "CERT_HAS_EXPIRED", "ERR_TLS_CERT_ALTNAME_INVALID", "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
    "DEPTH_ZERO_SELF_SIGNED_CERT", "SELF_SIGNED_CERT_IN_CHAIN",
  ]);
  const code = safeCodes.has(error?.code) ? ` (${error.code})` : "";
  process.stderr.write(`V1 database initializer failed during ${stage}${code}. Exception details and connection data were withheld.\n`);
  process.exitCode = 1;
});
