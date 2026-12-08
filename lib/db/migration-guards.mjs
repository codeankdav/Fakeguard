export const V1_DATABASE_IDENTITY = Object.freeze({
  hostname: "ep-square-term-bi2p5pk4.c-5.ap-southeast-1.aws.neon.tech",
  database: "trustshield_v1",
  role: "trustshield_v1_owner",
});
export const V1_1_PREVIEW_DATABASE_IDENTITY = Object.freeze({
  hostname: "ep-solitary-shadow-birsxrds.c-5.ap-southeast-1.aws.neon.tech",
  database: "neondb",
  role: "neondb_owner",
});
export function migrationIdentityForTarget(target = "v1") {
  if (target === "v1") return V1_DATABASE_IDENTITY;
  if (target === "v1_1_preview") return V1_1_PREVIEW_DATABASE_IDENTITY;
  throw new Error("Unknown TRUSTSHIELD_MIGRATION_TARGET.");
}

export function validateDatabaseUrl(rawUrl, expected = V1_DATABASE_IDENTITY) {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    throw new Error("DATABASE_URL_UNPOOLED is required.");
  }

  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("DATABASE_URL_UNPOOLED must be a valid PostgreSQL URL.");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("DATABASE_URL_UNPOOLED must use the postgres or postgresql scheme.");
  }
  const sslmodes = url.searchParams.getAll("sslmode");
  if (sslmodes.length !== 1 || sslmodes[0] !== "verify-full") {
    throw new Error("DATABASE_URL_UNPOOLED must set sslmode=verify-full.");
  }

  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  const role = decodeURIComponent(url.username);
  if (!role || !url.password) {
    throw new Error("DATABASE_URL_UNPOOLED must include the approved direct database credentials.");
  }
  if (["host", "user", "database", "dbname"].some((name) => url.searchParams.has(name))) {
    throw new Error("DATABASE_URL_UNPOOLED may not override its host, database, or role through query parameters.");
  }
  if (url.hostname.toLowerCase() !== expected.hostname.toLowerCase()) {
    throw new Error("DATABASE_URL_UNPOOLED hostname does not match the approved direct V1 Neon endpoint.");
  }
  if (database !== expected.database) {
    throw new Error("DATABASE_URL_UNPOOLED database does not match the approved V1 database.");
  }
  if (role !== expected.role) {
    throw new Error("DATABASE_URL_UNPOOLED role does not match the approved V1 owner role.");
  }
  return { hostname: url.hostname.toLowerCase(), database, role, sslmode: "verify-full" };
}

export function validateServerIdentity(row, expected = V1_DATABASE_IDENTITY) {
  if (!row || row.current_database !== expected.database) {
    throw new Error("Connected server database does not match the approved V1 database.");
  }
  if (row.current_user !== expected.role) {
    throw new Error("Connected server role does not match the approved V1 owner role.");
  }
}

export function validateClientTls(socket, expected = V1_DATABASE_IDENTITY) {
  if (!socket || socket.encrypted !== true) {
    throw new Error("Client connection is not encrypted with TLS.");
  }
  if (socket.authorized !== true || socket.authorizationError) {
    throw new Error("Client TLS certificate or hostname authorization failed.");
  }
  if (String(socket.servername ?? "").toLowerCase() !== expected.hostname.toLowerCase()) {
    throw new Error("Client TLS hostname does not match the approved direct V1 Neon endpoint.");
  }
}

export function verifyMigrationLedger(applied, migrations) {
  const current = new Map(migrations.map((migration) => [migration.name, migration.checksum]));
  for (const row of applied) {
    const checksum = current.get(row.name);
    if (!checksum) throw new Error(`Database contains an unknown migration record: ${row.name}.`);
    if (checksum !== row.checksum) throw new Error(`Migration checksum mismatch: ${row.name}.`);
  }
  return new Set(applied.map((row) => row.name));
}
