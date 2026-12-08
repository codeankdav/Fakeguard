# TrustShield V1.1 development status

## Phase 2 · AI inference accuracy and verdict integrity

Status: implemented and verified on `feature/v1.1-verification`.

Completed:

- Added a trusted system message and isolated untrusted title, URL, and content delimiters.
- Added JSON response-format requests, bounded output, required classification metadata, bounded strings, and array validation.
- Normalized supported and contradicted classifications to legacy `real` and `fake` only when independent corroboration is explicitly present.
- Normalized unsupported, insufficient-evidence, satire, non-factual, recent, unfamiliar, and uncorroborated claims to `uncertain`.
- Corrected unified adapter semantics so `fake` maps to `contradicted`, `real` maps to `supported`, and `uncertain` maps to `inconclusive`.
- Withheld numerical score presentation in the report while retaining legacy database fields and records.
- Added timeout and provider structured-request error responses.
- Added mocked regression coverage for genuine claims, fabricated claims, satire, recent events, conflicting evidence, malformed output, prompt injection, and zero-call homepage rejection.

Verification completed:

- API and frontend typechecks.
- Security and inference regression suites.
- API bundle and frontend build.
- V1 boundary verification.

Observed results: API and frontend typechecks passed, 31 security/extraction/inference/admin tests passed, V1 boundary verification passed, and the direct API esbuild bundle completed successfully.

Known blockers:

- Live web verification and purchased APIs are intentionally deferred to Phase 3.
- Existing database schema retains the legacy non-null confidence field. New reports stop displaying it, while legacy records remain unchanged.

## Phase 3A · Live fact-verification foundation

Status: implemented with the verification flag disabled by default.

Completed:

- Added bounded structured factual-claim extraction with server-generated claim IDs and a maximum of three claims.
- Added provider-independent `SearchProvider` and `FactCheckProvider` interfaces.
- Added typed evidence records with server-generated IDs, source metadata, retrieved passage, retrieval timestamp, source-independence key, and explicit retrieved, unavailable, insufficient, and rejected states.
- Reused `safeFetchText` for evidence retrieval, including SSRF, DNS rebinding, redirect, timeout, content-type, response-size, and cancellation controls.
- Added URL deduplication and preliminary hostname/publisher independence keys.
- Added bounded search and evidence budgets, concurrency limits, cancellation checks, and a 15-second orchestration budget contract.
- Added privacy-preserving query sanitization that removes URLs, emails, and common private identifiers and caps queries at 240 characters.
- Added a server-side invariant that evidence retrieval alone never produces a verified verdict. The foundation returns `insufficient_evidence` until a later adjudication stage establishes independent corroboration.
- Added mocked provider and public-fixture-style tests for claim bounds, privacy, deduplication, typed evidence, unavailable-by-default behavior, and insufficient evidence.

Provider evaluation recorded without activation:

- Brave Search API documents $5 per 1,000 Search requests, $4 per 1,000 Answers requests plus $5 per million tokens, a listed 50 requests/second Search capacity, subscription-level rate limits, API-key activation, and a credit card requirement. Its terms include provider use of search query data and third-party publisher rights constraints. [Brave pricing](https://brave.com/search/api/) · [Brave rate limits](https://api-dashboard.search.brave.com/documentation/guides/rate-limiting) · [Brave terms](https://api-dashboard.search.brave.com/app/documentation/general/terms-of-service)
- Google Fact Check Claim Search API requires an API key and is subject to Google API Terms of Service. Public documentation does not establish a guaranteed free production quota, so it remains an unconfigured adapter. [Google Fact Check API](https://developers.google.com/fact-check/tools/api)
- Microsoft Bing Web Search is an Azure commercial service with tier-dependent quotas and pricing. It remains a possible secondary provider, pending current Azure account terms and licensing review. [Bing Web Search pricing](https://azure.microsoft.com/en-us/pricing/details/cognitive-services/bing-web-search-api/)

Verification completed:

- API typecheck passed.
- Combined security, inference, extraction, admin, and verification suite passed: 36 tests.
- API and frontend typechecks, direct API bundle, frontend production build, V1 boundary verification, and `git diff --check` passed.
- Frozen lockfile consistency could not be re-run offline because the local pnpm store lacks the pnpm 11.2.2 package archive. The dependency manifest and lockfile were not changed during this phase.

Remaining Phase 3A blockers:

- No provider adapter is configured or activated.
- No live search or fact-check request is wired into the article route.
- Evidence adjudication, source-quality policy, claim-level UI, citations, and database/API versioning remain Phase 3B work.

## Phase 3B · Provider integration

Status: provider adapters implemented, unactivated, and disabled by default.

Completed:

- Added strict Google Fact Check Claim Search parsing for claim text, review URL, publisher, title, review date, and rating.
- Added optional Brave web-search parsing for URL, title, and snippet. Brave is used only when both its key and `TRUSTSHIELD_BRAVE_ENABLED=true` are present.
- Kept snippets as discovery metadata. Only server-fetched passages become evidence records.
- Added exact claim matching with token overlap and temporal-token checks, rejecting mismatched fact-check claims.
- Added stronger URL/title deduplication for syndicated or republished results.
- Added provider error classes for missing credentials, invalid responses, quota exhaustion, timeouts, and provider failures.
- Added global/per-investigation budgets before provider and evidence calls.
- Preserved the invariant that retrieved evidence alone cannot produce a verified verdict.

Provider setup requirements, without activation:

1. Obtain a Google Cloud API key with the Fact Check Tools API enabled.
2. Store it server-side as `GOOGLE_FACT_CHECK_API_KEY`.
3. Optionally obtain a Brave Search API key and store it server-side as `BRAVE_SEARCH_API_KEY`.
4. Set `TRUSTSHIELD_BRAVE_ENABLED=true` only in an explicitly approved environment. The master flag `TRUSTSHIELD_VERIFICATION_ENABLED` must also be `true` before verification can run.
5. Never place either key in `VITE_*` variables, browser code, logs, query strings, or source control.

No provider was activated, billed, or called during this phase. Retired Bing Search APIs are excluded.

Phase 3B remaining blockers:

- Verification is not wired into the article route or report UI.
- Claim-level adjudication against retrieved passages, citation rendering, and persisted versioned verification records remain Phase 4 work.
- The frozen lockfile check remains environment-blocked because the local pnpm store lacks the pnpm 11.2.2 archive.

Verification evidence for Phase 3B: 40 combined regression tests passed, API and frontend typechecks passed, API and frontend production builds passed, V1 boundary checks passed, and `git diff --check` passed. No provider request was made. Existing frontend build warnings are limited to sourcemap notices and the existing large-chunk warning.

Phase 4 readiness: ready for controlled route integration and claim-level report/API work after a provider credential review. Provider activation, billing, live requests, and persisted verification records remain intentionally gated.

## Phase 4 · Evidence comparison and claim-level verification

Status: implemented with live verification still disabled by default and additionally gated on an atomic distributed budget.

Completed:

- Added Groq-backed structured evidence adjudication over only server-retrieved evidence records.
- Added claim outcomes for supported, contradicted, mixed, insufficient evidence, and unavailable.
- Validated claim IDs, evidence IDs, claim ownership, HTTP source URLs, retrieved passages, publication dates, and source-independence keys before accepting decisive assessments.
- Rejected forged citations, mismatched claim evidence, future-dated evidence, absent passages, and model-invented citations.
- Required at least two independent retrieved source keys for decisive outcomes. No evidence is treated as misinformation proof.
- Preserved mixed outcomes and incomplete coverage and generated an overall summary without confidence percentages.
- Added bounded adjudication tokens, eight-second adjudication timeout, cancellation, and existing verification request deadlines.
- Integrated verification into the authenticated article route as an additive `verification.schemaVersion = "1.0"` response object. Persistence remains unchanged.
- Added an atomic-budget gate. Without `VERIFICATION_BUDGET_ATOMIC=true` and configured Upstash REST variables, live verification returns unavailable before provider calls. The current in-memory budget is test-only and cannot enable production verification.
- Added regression coverage for genuine and fabricated claims, misleading and conflicting evidence, syndication, outdated dates, forged citations, prompt injection, provider failures, and non-atomic budget refusal.

Verification evidence: API and frontend typechecks, 43 combined regression tests, API and frontend production builds, V1 boundary verification, and `git diff --check` passed. No live provider request was made.

Phase 5 readiness: persistence design is ready. The next phase must add additive versioned verification/claim/evidence records and authenticated retrieval before enabling any production verification path. No migration has been applied.

## Phase 5A · Evidence persistence and distributed budget hardening

Status: implemented on `feature/v1.1-verification`. Live verification remains disabled by default and no migration was applied.

Completed:

- Added an Upstash Redis Lua reservation budget with atomic global daily request/token counters and per-investigation request/token counters. Reservations are checked and incremented in one Redis operation with daily expiry.
- Added fail-closed behavior for Redis HTTP failures, malformed responses, exhausted budgets, missing credentials, and missing `VERIFICATION_BUDGET_ATOMIC=true`.
- Route integration now passes the distributed budget before verification provider calls. Configuration flags alone cannot enable live verification.
- Added concurrent multi-instance, quota exhaustion, malformed Redis, and Redis outage tests with mocked Upstash responses.
- Added additive tables for versioned verification results, claims, evidence, and citations with foreign keys, cascade behavior, status checks, uniqueness constraints, and indexes in `0004_verification_records.sql`.
- Added Drizzle schema exports and owner-scoped transactional persistence/retrieval services. Legacy V1 article rows are never backfilled with fabricated verification history.
- Added authenticated owner-scoped `GET /api/articles/{id}/verification`. Cross-user and missing-result requests return 404. Article deletion cascades through the migration foreign keys.
- Updated OpenAPI and regenerated React and Zod API clients with versioned verification response types.

Verification evidence: 58 combined tests passed, including database guard tests, API and frontend typechecks, API and frontend production builds, V1 boundary checks, and `git diff --check`. No remote migration, live Redis call, provider call, or credential configuration was performed.

Migration requirements: run the existing protected V1 migration preflight first, review the `0004_verification_records.sql` checksum, then apply through the existing migration runner only in an approved environment. No migration has been applied in this worktree.

Phase 5B readiness: ready for authenticated report retrieval/UI integration and operational retention controls after migration review. Live verification remains gated until production Upstash budget behavior is validated in a controlled environment.

## Phase 5B · Premium interactive verification reports

Status: implemented on `feature/v1.1-verification`. Live verification remains disabled and no database migration was applied.

Completed:

- Connected the authenticated owner-scoped verification retrieval hook to the existing article report route as an additive, failure-tolerant panel. A missing migration, disabled feature, provider failure, or partial response leaves the legacy V1 report intact.
- Added claim-level expandable cards with validated outcome labels, actual claim-distribution counts, coverage/partial states, rationale, supporting versus contradicting evidence, publisher/title/date metadata, retrieval dates, plain-text passages, and safe HTTP(S)-only source links.
- Kept snippets and model text out of the evidence UI unless they are present as server-returned retrieved passages. No confidence percentages or truth probabilities are rendered.
- Added loading, unavailable, insufficient-evidence, partial-result, and provider-failure messaging, reduced-motion-compatible animation, keyboard-native details controls, responsive layouts, and overflow-safe typography while preserving the cinematic shell.
- Replaced the deployed header's misleading “Local workspace” label with environment-aware “Protected workspace” / “Development workspace” text.
- Existing owner-scoped deletion and migration cascade behavior remain the retention control; no destructive UI or migration execution was added in this phase.

Verification evidence: frontend/API typechecks, API bundle, Vite production build, 45 combined security/inference/extraction/verification tests, V1 boundary verification, and `git diff --check` passed. The frontend build retains pre-existing sourcemap notices for tooltip/sheet and the existing large-chunk warning. Responsive browser automation was not available in this environment; no live provider, Redis, credential, or database call was made.

Remaining blockers:

- The additive migration must be reviewed and applied in an approved environment before persisted verification records can be displayed; until then the UI correctly reports unavailable verification.
- Live provider activation, operational retention scheduling, and production Upstash validation remain gated work.

Phase 6 readiness: ready for controlled browser acceptance testing and migration-gated operational rollout. Do not enable live verification until the migration and distributed budget behavior are validated in the target environment.

## Phase 6 · Usage, cost optimization and operational monitoring

Status: implemented with live verification disabled by default. No credentials, remote services, migrations, or production configuration were changed.

Completed:

- Added privacy-safe public-evidence caching keyed by a SHA-256 URL digest, freshness expiry, concurrent request coalescing, and per-source failure circuit breaking. Cached values contain only public fetched response data and use bounded TTLs; cache failures fail closed.
- Added usage accounting that explicitly separates estimated token reservations from measured provider tokens. Missing provider usage and costs remain `null`/unavailable; no expenditure is inferred.
- Added an admin-only `/api/admin/verification-usage` endpoint and a responsive cinematic admin usage panel covering request counts, estimated/measured tokens, latency, failures, cache hits/misses, feature state, and unavailable-cost messaging. No user identifiers, URLs, passages, or credentials are exposed.
- Extended the atomic Upstash budget contract with an adjudication reservation. The route reserves before the Groq evidence-adjudication call, while search, fact-check, and evidence retrieval already reserve before external calls. Exhaustion prevents adjudication and produces an actionable insufficient/unavailable result.
- Preserved owner-scoped deletion and migration cascade behavior for evidence retention. No destructive retention job or migration execution was introduced; operational deletion remains governed by the approved Phase 5A migration and authenticated article deletion.

Verification evidence:

- Complete applicable API/security/inference/verification suite: 47 tests passed, 0 failed. This includes the prior 45-test Phase 5B command plus two Phase 6 cache/coalescing/circuit-breaker tests.
- Phase 5A's reported 58 was a broader verification evidence count that included database guard checks and build/type/boundary validations; it was not the same Node TAP test selection. No tests were removed or weakened. The current reproducible TAP count is 47.
- API and frontend typechecks, API bundle, frontend production build, V1 boundary verification, and `git diff --check` passed. Existing tooltip/sheet sourcemap notices and the large frontend chunk warning remain. Frozen pnpm lockfile verification remains unavailable offline because the local store lacks pnpm 11.2.2.

### Isolated integration-testing runbook (not executed)

1. Provision an isolated PostgreSQL database, run the protected migration preflight, verify the `0004_verification_records.sql` checksum, apply it with the existing migration runner, and confirm legacy article rows are unchanged.
2. Provision a disposable Upstash Redis namespace. Set `VERIFICATION_BUDGET_ATOMIC=true`, `UPSTASH_REDIS_REST_URL`, and `UPSTASH_REDIS_REST_TOKEN` only in the isolated service. Run concurrent multi-instance reservations, exhaustion, timeout, malformed-response, and Redis-outage tests.
3. Configure disposable Google Fact Check and optional Brave credentials server-side only. Keep `TRUSTSHIELD_VERIFICATION_ENABLED=false` for baseline; enable only for the isolated run and verify every provider retry and adjudication call consumes an atomic reservation.
4. Run authenticated browser acceptance: owner retrieval, cross-user 404, loading/unavailable/partial states, expandable claims, safe evidence links, deletion cascade, responsive desktop/tablet/mobile layouts, keyboard navigation, and reduced-motion behavior.
5. Roll back by disabling the feature flag, revoking disposable provider/Redis credentials, stopping the isolated service, and restoring the database snapshot. Do not delete legacy V1 rows or apply rollback SQL to production without review.

Remaining blockers:

- Usage counters and cache are process-local; durable cross-instance telemetry and scheduled retention require an approved operational datastore/design.
- Provider retries/circuit policy is bounded at the evidence-source layer; live provider activation still requires the isolated Redis runbook to validate retry reservation behavior end-to-end.
- No browser automation or live integration was available in this environment.

Phase 7 readiness: ready for isolated migration/Redis/provider integration testing and durable telemetry design. Keep live verification disabled until those controls are demonstrated in the target environment.

## Phase 7A · Isolated integration environment preparation

Status: prepared only; no database, Redis, provider, credential, or production service was accessed.

Completed:

- Reviewed `0004_verification_records.sql`: additive tables, foreign keys, checks, indexes, one result per article, cascade behavior, and no destructive legacy-table mutation. Added `lib/db/migration-safety.test.mjs` to guard these properties and checksum drift.
- Confirmed the migration runner is read-only under `--preflight`, requires the approved direct hostname/database/role, `sslmode=verify-full`, certificate and hostname validation, rejects unexpected public tables, validates the ledger, and applies only inside a transaction with an advisory lock. Isolated rollback is snapshot restore; no production rollback SQL is provided.
- Added `docs/release/V1_1_PHASE7A_ISOLATED_ENV.example` and `docs/release/V1_1_PHASE7A_INTEGRATION_RUNBOOK.md` with disabled-by-default variables, owner setup, migration, Redis concurrency, provider checklist, accuracy fixtures, browser acceptance, frozen install, and rollback steps.
- Confirmed verification external-call classes reserve atomically before calls: search, fact-check, evidence retrieval, and Groq adjudication. Retries must reserve again through the distributed budget contract. Live verification remains disabled.
- Documented process-local cache/circuit state, process-local usage telemetry, and absent scheduled retention. Proposed cost-effective next step: shared Redis cache/telemetry with bounded TTL plus a small additive metrics table or managed timeseries sink; retention via reviewed database cron deleting only verification children under owner policy.

Verification evidence:

- Migration safety suite: 2 tests passed.
- Existing applicable API/security/inference/verification suite remains 47 tests passed; no tests were removed or weakened.
- Frozen-lockfile installation was not executed because the local offline store lacks the pinned pnpm 11.2.2 archive. The exact command is recorded in the runbook: `corepack pnpm install --frozen-lockfile`.
- No remote preflight, migration, Redis call, provider call, browser automation, or credential check was performed.

Phase 7B readiness: ready for owner-approved isolated PostgreSQL/Upstash provisioning and runbook execution. Preserve the identity/TLS guards and keep live verification disabled until every isolated test passes.

## Phase 7B.1 · Preview-deferred implementation completion

Owner decision: local infrastructure integration and browser acceptance are deferred until an isolated Vercel Preview deployment.

Completed without activating live verification:

- Added `inspectVerificationConfiguration()` with fail-closed checks for Groq, Google/Brave provider availability, atomic Redis budget configuration, and explicit warnings for incomplete optional Brave setup.
- Added reproducible benchmark fixtures at `fixtures/verification/phase7_accuracy_cases.json` covering genuine, fabricated, satire, recent, conflicting, syndicated, forged-citation, and prompt-injection cases.
- Added protected Preview deployment instructions at `docs/release/V1_1_PHASE7B_PREVIEW_DEPLOYMENT.md`, including environment separation, migration preflight/apply gates, rollback, provider configuration, and Redis safeguards.
- Preserved existing process-local cache/telemetry limitations and documented the required distributed Redis/metrics follow-up rather than fabricating cross-instance measurements.

Verification evidence: 50 applicable tests passed, including the new configuration guard and migration safety tests; API/frontend typechecks and `git diff --check` passed. Deferred Preview PostgreSQL/Redis integration, migration execution, provider calls, browser acceptance, and frozen-lockfile installation remain pending—not passed. Live verification remains disabled.

Remaining deployment requirements:

1. Owner provisions isolated Neon direct TLS identity/database and separate Upstash namespace/token.
2. Owner supplies Preview-only server variables from the protected deployment guide; no secrets in `VITE_*` variables.
3. Run read-only migration preflight, snapshot the isolated database, then apply `0004` only after checksum/identity review.
4. Execute multi-instance Redis budgets, provider failure/retry reservations, transactional persistence/cascade, owner isolation, and browser acceptance tests.
5. Enable `VERIFICATION_BUDGET_ATOMIC=true`, then verification, only after all isolated checks pass. Production remains disabled.

Phase 7B.2 readiness: implementation-ready, infrastructure-pending. No migration, commit, push, deployment, credential configuration, or production change was performed.

## Phase 8A · Final release candidate preparation

Status: Preview-candidate artifacts prepared; no staging, commit, push, merge, migration, credential configuration, or deployment performed.

Completed:

- Added the credential-free `V1_1_RELEASE_CANDIDATE_MANIFEST.txt` and extended `V1_RELEASE_CHECKLIST.md` with V1.1 Preview gates, branch protection, migration/provider activation, rollback, and deferred-check requirements.
- Reviewed the branch against `release/v1-text-url`: V1 authentication, cinematic frontend, admin dashboard, database guards, SSRF protections, legacy report paths, and `fakeguard-source` remain outside the V1.1 verification changes.
- Confirmed verification is disabled unless explicitly enabled and atomically budgeted; missing verification tables remain non-fatal because the legacy article route and report render independently of persisted verification.
- Confirmed Preview configuration requirements in `V1_1_PHASE7B_PREVIEW_DEPLOYMENT.md`; production auto-promotion is not authorized for this feature branch.

Verification evidence:

- Frozen lockfile install passed offline with pnpm 11.2.2: `corepack pnpm install --frozen-lockfile --offline --ignore-scripts`.
- 50 applicable regression/database-guard tests passed.
- API/frontend typechecks, API bundle, frontend production build, V1 boundary checks, secret-pattern review, and `git diff --check` passed.
- `pnpm audit --prod` could not complete because registry access is unavailable in this environment; no vulnerability result is claimed. Existing license review remains the prior owner-confirmed static review.

Deferred and still pending:

- Protected Vercel Preview runtime, isolated Neon preflight/migration, Upstash distributed concurrency and retry tests, provider calls, browser acceptance, and production smoke checks.
- Distributed cache/telemetry and scheduled retention remain process-local or unavailable until shared infrastructure is approved; no metrics or costs are fabricated.

Phase 8B readiness: release-candidate implementation is ready for owner-controlled protected Preview deployment. Enable verification only after all isolated infrastructure and browser gates pass.

## Phase 8B · Safe GitHub release preparation

Status: staging preparation only. No files are staged; no commit, push, merge, Vercel deployment, migration, or production change occurred.

Completed:

- Added macOS-compatible `scripts/stage-v1-1-preview.sh`. It requires `feature/v1.1-verification`, an empty index, the reviewed candidate manifest, explicit per-path `git add`, excluded-path checks, staged diff validation, and staged-content Gitleaks verification. It never uses `git add -A` and never commits or pushes.
- Reviewed outgoing history and current secret patterns. Only synthetic fixture credentials and redacted example placeholders are present; `.env*`, private records, model weights, build output, and `fakeguard-source` are excluded.
- Confirmed verification remains disabled by default and legacy V1 analysis does not require migration `0004`; persisted verification is additive and failure-tolerant.

Owner commands (native Terminal, after Preview isolation/protection is configured):

```sh
cd /path/to/trustshield-v1
git switch feature/v1.1-verification
corepack pnpm install --frozen-lockfile
git diff --check
./scripts/stage-v1-1-preview.sh
gitleaks detect --staged --no-banner --redact
git diff --cached --check
git log --all --oneline --decorate -20
git diff --cached --stat
git commit -m "Prepare TrustShield V1.1 verification Preview"
git push -u origin feature/v1.1-verification
```

Do not run the commit/push commands until the protected Vercel Preview project, isolated Neon/Upstash resources, migration rollback snapshot, and automatic-deployment protections are approved. A GitHub push may trigger Vercel automatically; production promotion must remain disabled.

Verification evidence: prior 50-test suite, typechecks, production builds, V1 boundary checks, frozen-lockfile install, and `git diff --check` remain passing. Gitleaks execution against staged content is pending because nothing is staged and the local binary is not assumed installed. Protected Preview, remote migration, distributed Redis, provider, and browser checks remain pending.

Phase 8C readiness: safe staging tooling is ready; release execution is owner-gated on Preview isolation and protection.

## Redis namespace isolation

Added explicit server-side `TRUSTSHIELD_REDIS_NAMESPACE` validation and namespacing for rate-limit and verification-budget keys. Verification requires a dedicated namespace and fails closed when it is missing or unsafe. Reserved `v1`, `all`, `flush`, prefix-injection, uppercase, whitespace, and destructive-command-like values are rejected. No `FLUSHALL`, `FLUSHDB`, or unscoped cleanup operation exists. Live verification remains disabled by default.

## V1.1 migration identity allowlist

Added explicit `TRUSTSHIELD_MIGRATION_TARGET` selection. `v1` preserves the original pinned Neon identity; `v1_1_preview` selects the reviewed `trustshield-v11-testing` identity (`ep-solitary-shadow-birsxrds.c-5.ap-southeast-1.aws.neon.tech`, `neondb`, `neondb_owner`). Unknown targets are rejected. When `v1_1_preview` is selected, `.env` is not loaded as a fallback and `DATABASE_URL_UNPOOLED` must be explicitly supplied. URL identity, `sslmode=verify-full`, TLS certificate/hostname validation, ledger checksums, transaction boundaries, advisory locks, and schema guards remain enforced.

Migration safety tests now cover both identities and cross-target rejection. No remote preflight or migration was run.

## Phase 9 · Live verification integration testing

Owner-reported Preview status: commit `5c28c27` is deployed, Clerk/text analysis work, four isolated Neon migrations are applied, Google Fact Check is enabled for Preview, `preview-v11` is the Redis namespace, Brave remains disabled, and production dependency audit reported no known vulnerabilities.

Local integration readiness: no approved Preview credentials are present in this process environment, so no Google, Redis, database, or authenticated Preview request was made. Local provider/budget/citation/persistence guards and homepage extraction regressions passed as part of the 49-test targeted run. Live checks remain pending, not passed.

Homepage error finding: extraction checks rejection patterns against the entire cleaned body before homepage classification. Navigation text such as “subscribe” or cookie-consent copy can therefore produce `PAYWALL_OR_CONSENT` instead of `HOMEPAGE_NOT_ARTICLE`. The safer fix is to classify URL homepages before broad rejection-pattern checks, or evaluate rejection patterns only inside the dominant article candidate; no production change was made during Phase 9.

Owner-only bounded checks, using Preview variables without printing them:

```sh
curl --fail-with-body --max-time 8 -sS -G 'https://factchecktools.googleapis.com/v1alpha1/claims:search' --data-urlencode 'query=the Earth orbits the Sun' --data 'pageSize=1' --data-urlencode "key=$GOOGLE_FACT_CHECK_API_KEY" >/tmp/trustshield-google-check.json
TRUSTSHIELD_REDIS_NAMESPACE=preview-v11 node --experimental-strip-types --test artifacts/api-server/src/services/verification/budget.test.ts
```

Do not enable verification until the owner confirms Google parsing, Upstash atomic concurrency/exhaustion and namespace separation, transactional persistence/owner retrieval, and authenticated browser acceptance. Keep `TRUSTSHIELD_VERIFICATION_ENABLED=false` and `VERIFICATION_BUDGET_ATOMIC=false` until then.

## Phase 9B · Live Redis integration validation and homepage extraction

Implemented locally:

- Added `scripts/test-live-upstash-v11.mjs`, which accepts the approved Upstash URL/token interactively, generates a unique `phase9b-*` namespace, uses the production `UpstashVerificationBudget` implementation, performs eight concurrent atomic reservations with quota exhaustion, verifies TTL, and deletes only its four generated keys. It never flushes Redis or touches V1 keys. The script was not executed in this environment.
- Homepage classification now precedes broad subscription/consent text checks, preventing navigation links from producing paywall errors while preserving paywall detection for individual article URLs.
- Added regression tests for homepage precedence and genuine individual-article paywalls.

Verification: targeted local command passes 45 tests including the new extraction regressions and budget argument regression. Live Upstash concurrency, namespace separation, Google request, transactional persistence, authenticated retrieval, and browser checks remain pending because Preview credentials and runtime access were not available locally. Verification remains disabled.

Owner command (run only with approved Preview credentials; do not log or paste secrets):

```sh
node --experimental-strip-types scripts/test-live-upstash-v11.mjs
```

## Phase 9C · Final integration and release readiness

Completed locally:

- Fixed the live Upstash script to use a genuinely non-echoing TTY token prompt. Non-TTY execution now fails safely rather than exposing or echoing the token.
- Added an opt-in isolated integration test plan at `phase9-integration.test.ts` covering transactional persistence/rollback, citation integrity, owner-scoped retrieval, cascade deletion, bounded Google Fact Check, and insufficient-evidence handling. These tests remain skipped unless `TRUSTSHIELD_V11_INTEGRATION=true` is explicitly set in the protected Preview runner.
- Confirmed homepage precedence and individual-article paywall regressions remain covered.

Remaining owner actions:

1. Run `node --experimental-strip-types scripts/test-live-upstash-v11.mjs` from a protected TTY with the approved Preview Upstash URL/token.
2. Run the skipped isolated suite only against the approved Preview database/provider configuration:

```sh
TRUSTSHIELD_V11_INTEGRATION=true TRUSTSHIELD_VERIFICATION_ENABLED=false VERIFICATION_BUDGET_ATOMIC=false node --experimental-strip-types --test artifacts/api-server/src/services/verification/phase9-integration.test.ts
```

3. Complete authenticated browser acceptance and persistence/cascade verification. Keep verification disabled until all gates pass; no live credentials or integration calls were used locally.

## Consolidated Phase 9C owner runner

Added `scripts/run-phase9c-integration.mjs`, a single protected-TTY runner that accepts the isolated V1.1 Neon URL, Google key, and rotated Upstash credentials without echoing them; validates the allowlisted identity and verify-full TLS configuration before connecting; forces `DATABASE_URL` and `DATABASE_URL_UNPOOLED` to the supplied isolated URL; keeps verification and Brave disabled; performs bounded Google parsing, real atomic Redis reservations with temporary namespace cleanup, and synthetic transactional persistence/cascade checks. It never applies migrations or touches V1 records. The runner was not executed locally because credentials and remote access were unavailable.

Local final checks: 50 test cases reported (45 passed, 5 intentionally skipped isolated integration cases), API/frontend typechecks passed, API/frontend production builds passed, full Gitleaks scan passed with no leaks, and `git diff --check` passed. Remaining owner gates are execution of the consolidated runner, authenticated Preview/browser acceptance, and explicit approval before enabling verification.

## Final isolated migration result

Owner-reported isolated V1.1 Neon preflight completed successfully: all four migrations applied, nine public tables present, TLS/certificate/hostname validation passed, and no migrations remain pending. This result was supplied by the owner; no remote database was accessed from this worktree. The migration identity allowlist and target safeguards remain covered by local regression tests. Live verification remains disabled.

## Phase 7B.1 · Isolated infrastructure preflight

Status: configuration-only review; no network calls, database queries, Redis commands, migrations, provider calls, or secret exposure occurred.

Readiness findings:

- `.env` contains non-empty PostgreSQL and Upstash values, but they are not proven isolated. The PostgreSQL URL resolves to a Neon pooler hostname, while the migration guard requires the approved direct Neon hostname and `sslmode=verify-full`; it is not eligible for Phase 7B.2 as configured. `.env.preview` references the same Upstash host and contains non-empty credentials, so it must be treated as shared/production-risk until the owner proves namespace isolation. Values were not printed.
- Verification flags and provider keys are absent from local runtime configuration, so verification remains disabled. No Google or Brave credential is configured locally.
- The existing migration guard protects the V1 database identity, role, TLS certificate, hostname, schema shape, migration ledger, checksum, transaction, and advisory lock. Reusing the discovered resources cannot be approved without owner-confirmed isolated identities and a disposable snapshot.

Required owner actions for Phase 7B.2:

1. Provision a disposable Neon database/role with a dedicated hostname and TLS certificate, or obtain explicit approval for a separate integration identity in the guard. Provide `DATABASE_URL_UNPOOLED` with direct host, database, role, password, and `sslmode=verify-full`; do not use the pooler URL.
2. Provision a separate Upstash Redis namespace/database and token. Provide `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`; confirm no V1 rate-limit or application keys share the namespace.
3. Keep `TRUSTSHIELD_VERIFICATION_ENABLED=false`, `VERIFICATION_BUDGET_ATOMIC=false`, and `TRUSTSHIELD_BRAVE_ENABLED=false` until read-only preflight and snapshots pass. Configure disposable provider keys only after infrastructure approval.
4. Run the exact commands in `V1_1_PHASE7A_INTEGRATION_RUNBOOK.md`, beginning with `node lib/db/migration-safety.test.mjs` and the read-only `migrate.mjs --preflight`. Do not run `--apply` in this phase.

Remaining blockers: no verified isolated PostgreSQL identity, no verified isolated Redis namespace, no remote schema inspection, no Redis concurrency test, no provider configuration, and no browser runner. Phase 7B.2 is not ready until the owner supplies isolated resources and approves the guarded preflight.
