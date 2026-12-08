# V1 operations and deployment

## Local startup

Use Node.js 22 and the pinned pnpm 11.2.2. Create a local `.env` from `.env.example` and configure a disposable development database, Clerk development credentials, and inference credentials in the local environment. The relevant variable names are `DATABASE_URL`, `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, `VITE_CLERK_PUBLISHABLE_KEY`, `LLM_PROVIDER`, `GROQ_API_KEY`, `GROQ_MODEL`, and `TRUST_PROXY_HOPS`. Local analysis rate limiting can use the in-memory development store; production requires both Upstash REST variables. Never copy real credentials into documentation or source control.

From the repository root:

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm --filter @workspace/api-server run build
pnpm --filter @workspace/fakeguard run build
```

Run each process in its own terminal:

```sh
pnpm --filter @workspace/api-server run dev
```

```sh
node --env-file=.env ./node_modules/vite/bin/vite.js --config ./artifacts/fakeguard/vite.config.ts --host 0.0.0.0
```

The API listens on port 3001 and Vite on port 5173. The API loads the repository root `.env` before importing DB-dependent modules. Launching Vite with Node's `--env-file=.env` loads the same root file for config-time values; Vite exposes only `VITE_*` values to browser code. The frontend development proxy defaults to `http://localhost:3001` and can be overridden with `VITE_API_URL`.

## V1 database initialization

The initializer and read-only preflight use `DATABASE_URL_UNPOOLED` exclusively. Configure it only in a protected operator environment with the owner-approved direct database endpoint, database, role, and full certificate/hostname verification. The initializer rejects a missing direct URL, pooled endpoint, unexpected database/role, and non-verified TLS. It verifies the connected Node TLS socket is encrypted and certificate-authorized for the configured hostname. Application traffic continues to use `DATABASE_URL`. Preflight output reports endpoint identity and boolean TLS checks without printing credentials. The initializer refuses unexpected public tables. First application requires an empty public schema. Later runs verify SHA-256 checksums and skip already recorded migrations. Each migration and its ledger update run in one transaction under a PostgreSQL advisory lock. The initializer includes articles, conversation/message history, and admin audit logs; it does not include multimodal tables.

From the repository root, run the read-only preflight first:

```sh
pnpm db:v1:preflight
```

Only after reviewing the preflight output and separately approving the database mutation, apply the migrations:

```sh
pnpm db:v1:migrate
```

Do not use `drizzle-kit push` or `push-force` for V1 initialization. The migration command has not been run for this release preparation.

## Local HTTP smoke check

With the API and frontend terminals running, use a third repository-root terminal:

```sh
curl -i http://localhost:3001/api/healthz
curl -i http://localhost:3001/api/readyz
curl -i -X POST http://localhost:3001/api/analyses -H 'Content-Type: application/json' -d '{}'
curl -i -X POST http://localhost:3001/api/uploads -H 'Content-Type: application/json' -d '{}'
curl -I http://localhost:5173/
```

Expected responses: health `200`, readiness `200` when the configured DB is reachable, both disabled media endpoints `410` with `CAPABILITY_DISABLED`, and frontend `200`.

## R5A local admin browser verification

1. Start the API and frontend using the local startup commands above. Use a disposable development database containing the V1 schema and Clerk development accounts. Set one account's Clerk server-controlled `publicMetadata.role` to `admin`; use a second account with no admin role.
2. Open `http://localhost:5173/sign-in`, authenticate as the administrator, then visit `http://localhost:5173/admin`. Confirm the dedicated Operations navigation, metric cards, daily chart, directory, dependency status, capability panel, and audit log load. Compare counts with read-only SQL aggregates over `articles`; the admin view never selects or returns article content.
3. Check the date inputs (including a range with no results), account-reference search and pagination, audit search/outcome filter and pagination, refresh button, keyboard focus, and browser reduced-motion preference. Inspect at 390 px, 768 px, and 1280 px viewport widths for overflow and navigation access.
4. In a second private browser session, sign in as the non-admin and open `/admin`. The page must show access denied; authenticated calls to `/api/admin/overview` must return `403`. Call the same endpoint without a Clerk session and verify `401`.
5. Verify public sharing is disabled: `GET /api/articles/shared/example` returns `410` with `CAPABILITY_DISABLED`; an authenticated `POST /api/articles/1/share` returns the same status and code. Confirm report detail has no Share report control and `/shared/example` displays the private-report notice.
6. Inspect `/api/admin/system-health` while signed in as admin. It may report Neon healthy after a live DB probe. Clerk, Groq and Upstash are checked using bounded read-only requests and report `healthy`, `unavailable`, or `not_configured`; results are cached for 30 seconds. No tokens, connection strings, provider errors, article content, or raw Clerk user IDs should appear in responses. Request timing/status, inference duration/outcome and rate-limit denials are available in platform logs; aggregate usage remains unavailable in the admin UI.

These steps are local acceptance instructions. A successful build or typecheck does not establish browser behavior or production service health.

## Configuration

Copy `.env.production.example` into the deployment provider's environment settings by entering values directly into its secret manager. Do not commit `.env` files or place server secrets in `VITE_*` variables. Run `node scripts/validate-v1-config.mjs` against the intended environment before deployment. The validator prints missing variable names only, never secret values.

Required application variable names: `DATABASE_URL`, `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, `GROQ_API_KEY`, `GROQ_MODEL`, `LLM_PROVIDER`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `ALLOWED_ORIGINS`, `PUBLIC_APP_URL`, `TRUST_PROXY_HOPS`, `VITE_CLERK_PUBLISHABLE_KEY`. Migration commands additionally require `DATABASE_URL_UNPOOLED`; it is not used for application traffic. Optional variable names: `PORT`, `LOG_LEVEL`, `LOCAL_DEV_RATE_LIMIT_PER_MIN`, `LOCAL_DEV_RATE_LIMIT_PER_DAY`, `NODE_ENV`.

The Vercel preview/production project requires the 12 application variables above. `DATABASE_URL_UNPOOLED` belongs only in a protected operator environment for read-only preflight and separately approved migration work. The Vite publishable key is public but must match the server Clerk instance. Never add secret values as `VITE_*` variables. The config validator checks presence, production key format, HTTPS origins, and proxy-hop range without printing values.

## Vercel

1. Push the reviewed `release/v1-text-url` branch to the selected GitHub repository. Import that repository/branch into Vercel. Select the repository root as project root and retain `vercel.json` settings: frozen pnpm install, frontend build followed by API Vercel bundle, `artifacts/fakeguard/dist/public` output, and 60-second API function maximum.
2. Add the required production environment variables in Vercel's protected environment settings. Use matching production Clerk keys and origin settings. Confirm the chosen Groq model is available to the account and set a budget/quota alert.
3. Provision a PostgreSQL service with TLS certificate and hostname verification, connection limits suitable for serverless execution, backups, and an approved retention policy. `DATABASE_URL` must identify that exact service for application traffic; configure `DATABASE_URL_UNPOOLED` with its approved direct endpoint for V1 preflight and migrations. Do not migrate until the owner has reviewed the generated SQL and backup.
4. Configure Upstash Redis REST credentials. Production analysis fails closed if limits cannot be enforced.
5. Run the config validator in a protected CI/deployment shell; deploy a preview and inspect function logs without logging request content. `GET /api/healthz` is liveness; `GET /api/readyz` also checks database and production inference/rate-limit configuration.
6. Review text and URL cases with non-sensitive inputs, auth, ownership, admin permissions, and explicit 410 responses for media routes before an owner-approved production deployment.

`vercel.json` builds the React/Vite frontend and bundles the Express API as one function with a 60-second maximum. The sync article workflow is intentionally selected to avoid a worker. Local builds do not prove production duration, cold-start, connection-pool, or provider quota behavior.

After the preview environment variables have been entered in Vercel, an operator can link and create a preview from the repository root:

```sh
npx vercel link
npx vercel env pull .env.preview --environment=preview
node --env-file=.env.preview scripts/validate-v1-config.mjs
npx vercel deploy
```

Keep `.env.preview` local and ignored. Do not run database migrations as part of a build or deployment. Review preview output and complete the acceptance procedure below and production-only checks in `V1_RELEASE_CHECKLIST.md` before promotion.

## Preview acceptance procedure

1. Confirm the preview uses the intended Vercel project, branch, build settings, and protected preview variables. Run the config validator in the protected deployment shell; review only its status and variable names.
2. Confirm `GET /api/healthz` and `GET /api/readyz` behave as expected. Inspect function logs for credential or submitted-content leakage.
3. Run the owner-approved 10 browser acceptance checks against the preview. Record each check as pass/fail with a timestamp and sanitized evidence reference; never attach browser storage state, cookies, tokens, or private test evidence to the release repository. Owner confirmation must be labeled as such unless an independent reviewer actually repeats the checks.
4. Verify text and public URL assessment, saved history, report detail, deletion, sign-out, and a second account's inability to access another owner's records.
5. Verify admin and non-admin permissions, admin response privacy, and expected 401/403 behavior. Confirm report sharing, uploads, and background analysis stay disabled with their documented `410 CAPABILITY_DISABLED` behavior.
6. Review at 390, 768, 1280, and 1440 CSS-pixel widths, keyboard navigation, reduced motion, and loading, empty, and error states. Treat any frontend changes as out of scope while the design is frozen; report findings for owner triage.
7. Capture the preview URL, build identifier, check results, and unresolved failures in the release record. Do not promote until the security and operations gates in `V1_RELEASE_CHECKLIST.md` have an owner-approved disposition.

## Migration plan

1. Take and verify a database backup; record the current schema revision and confirm a tested restore target.
2. Review the additive `lib/db/migrations/0003_admin_audit_logs.sql` against the target schema. Apply only after explicit production migration approval using the approved migration executor.
3. Verify table/index presence and owner-scoped article reads in a staging database. No article table rewrite or deletion is included.
4. Record deployment version, migration revision, and health/readiness outputs. Monitor API errors, DB connection pressure, Groq status/latency/quota, and Upstash failures.

No migration or remote database action was performed for this release work.

## Rollback

1. Disable new Vercel traffic by restoring the previous deployment alias/version; do not delete the current deployment or database records.
2. Keep the additive audit table in place during application rollback. The prior application can ignore it; do not drop the table as a rollback step.
3. If DB connectivity or provider errors triggered rollback, preserve logs with request content redacted and compare against health/readiness and provider status.
4. Restore a database backup only if corruption is confirmed and after owner approval, with a reviewed recovery point and impact assessment.
5. Re-enable traffic only after auth, ownership, rate-limit, and text/URL smoke checks pass. Do not enable image/audio/video or background analysis as a workaround.
