# TrustShield V1.1 Phase 7A isolated integration runbook

This runbook is preparation only. It must use disposable PostgreSQL/Upstash resources and never production values.

## Owner setup

1. Create an isolated database and Redis namespace. Do not reuse a discovered endpoint. Copy `V1_1_PHASE7A_ISOLATED_ENV.example` to an ignored local file and fill only disposable values.
2. The current migration guard intentionally permits only the approved V1 Neon identity (`ep-square-term-bi2p5pk4...`, database `trustshield_v1`, role `trustshield_v1_owner`) and `sslmode=verify-full`. For an isolated run, obtain explicit owner approval to add a separate integration identity to the guard; never bypass or weaken the check.
3. Keep `TRUSTSHIELD_VERIFICATION_ENABLED=false`, `VERIFICATION_BUDGET_ATOMIC=false`, `TRUSTSHIELD_BRAVE_ENABLED=false` for baseline. Enable them only after preflight and credential review.

## Safety and migration

```sh
node lib/db/migration-safety.test.mjs
TRUSTSHIELD_MIGRATION_TARGET=v1_1_preview DATABASE_URL_UNPOOLED='(isolated verify-full direct URL)' node lib/db/migrate.mjs --preflight
```

Confirm the JSON identity, TLS flags, empty/known schema, pending migration checksum, and `safeToApply`. Snapshot first. Apply only after review:

```sh
TRUSTSHIELD_MIGRATION_TARGET=v1_1_preview DATABASE_URL_UNPOOLED='(isolated verify-full direct URL)' node lib/db/migrate.mjs --apply
```

Rollback is snapshot restore in the isolated database; do not write rollback SQL against production. Article deletion must be tested for verification-result cascade behavior.

## Redis and provider checks

Set `VERIFICATION_BUDGET_ATOMIC=true` plus `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` only for the disposable namespace. Run:

```sh
node --experimental-strip-types --test artifacts/api-server/src/services/verification/budget.test.ts
```

Use disposable `GOOGLE_FACT_CHECK_API_KEY`; optionally set `BRAVE_SEARCH_API_KEY` and `TRUSTSHIELD_BRAVE_ENABLED=true`. Confirm provider keys never enter `VITE_*`, logs, URLs, fixtures, or browser bundles. Google Fact Check requires the API enabled on the isolated project; Brave is optional and subject to account quota/terms.

Verify atomic reservations for every search, fact-check, evidence fetch, retry attempt, and Groq adjudication call. Exhaust global and per-investigation request/token limits and confirm fail-closed behavior across two service instances.

## Accuracy/browser acceptance

Use public/synthetic fixtures only: genuine claim, fabricated claim, satire, recent event, conflicting sources, syndicated duplicate, outdated evidence, forged citation, prompt injection, homepage/listing, paywall, malformed HTML, and inaccessible source. Confirm no fabricated evidence, no confidence percentages, safe links, owner isolation, deletion cascade, loading/partial/unavailable states, keyboard navigation, reduced motion, and desktop/tablet/mobile layouts.

Browser automation is not installed in this worktree; use the existing frontend dev/build flow with a disposable authenticated Clerk test identity when an approved browser runner is available.

## Install reproducibility and rollback

Use the repository-pinned pnpm version and frozen lockfile:

```sh
corepack pnpm install --frozen-lockfile
```

If the pnpm archive is absent from the offline store, stop and provision the approved package cache; do not regenerate the lockfile. Disable the feature flag, revoke disposable credentials, stop isolated services, and restore the pre-run database snapshot to roll back.
