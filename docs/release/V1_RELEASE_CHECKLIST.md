# TrustShield V1 release checklist

## Release scope

- [x] Text and public URL assessment only, through synchronous `POST /api/articles`.
- [x] Clerk authentication, server-trusted RBAC, owner-scoped article history, and production rate limiting are in the release boundary.
- [x] URL retrieval uses SSRF protections. Public report sharing is disabled in the interface and API.
- [x] Image, audio, video, uploads, analysis jobs, background workers, and model-serving services are disabled or excluded from V1.
- [x] Vercel configuration builds the frontend and one synchronous API function.

## Verification recorded for this release audit

- [x] Owner-confirmed security and inference tests passed: 26/26.
- [x] Owner-confirmed frontend, API, and Vercel builds passed.
- [x] Owner-confirmed V1 boundary verification passed.
- [x] Owner-confirmed `pnpm audit --prod` reported “No known vulnerabilities found.” Owner also confirmed Node.js 22.23.5 and pnpm 11.2.2.
- [x] Owner-confirmed V1 boundary verifier, typechecks, and API contract generation passed as recorded in the preceding release evidence.
- [x] This audit searched all package manifests, both Vite configs, workspace config, and `pnpm-lock.yaml`: the three removed Replit plugins are absent. The lockfile diff removes their package, snapshot, catalog, and importer entries.
- [x] Static lockfile consistency check compared dependencies, devDependencies, and optionalDependencies in all 11 workspace manifests with the lockfile importer specifiers; all matched. This is a structural check, not a pnpm frozen-install result.
- [ ] `pnpm install --frozen-lockfile` remains to be confirmed in native Terminal. In this audit environment, `pnpm --version` stalled; the requested elevated install approval was rejected before execution. Do not regenerate the lockfile unless that command reports an inconsistency.
- [x] Dependency license review completed for the 519 lockfile package records: local installed metadata matched 510 records; the remaining 9 are optional platform-specific binaries and were reviewed against their upstream license families. Identified licenses are MIT, ISC, BSD, Apache-2.0, BlueOak, Python-2.0, Unlicense, 0BSD, MPL-2.0, and CC-BY-4.0. `lightningcss` and its platform binaries are MPL-2.0; `caniuse-lite` is CC-BY-4.0. These are build-time dependencies. No AGPL/GPL/SSPL or unlicensed third-party dependency was identified. Retain applicable upstream notices when redistributing covered source or tooling. The three removed Replit packages have unknown license metadata in the stale local installation but are absent from the release lockfile.
- [x] `git diff --check` passed after the current edits. `.env` and `.env.preview` are ignored; the tracked examples contain variable names with empty values only.
- [x] Candidate content review found only deliberately fake probe credentials in tests; no live credential was found. This was a targeted heuristic review, not a dedicated secret scanner or full personal-data detector.
- [ ] Live HTTP smoke checks, remote database preflight, preview runtime checks, and production service checks remain pending.
- [ ] Live HTTP smoke checks, remote database preflight, preview runtime checks, and production service checks remain pending.

## Browser acceptance

- [x] Owner-confirmed: all 10 final browser acceptance checks passed. This is owner-reported confirmation; this audit did not independently automate or reproduce the browser checks.
- [ ] Repeat the preview acceptance procedure in `V1_OPERATIONS.md` against the actual deployment before production promotion.

## Security and operations gates before production

- [x] Dependency advisory audit completed with no known vulnerabilities reported by the owner-confirmed `pnpm audit --prod` run.
- [ ] Run `pnpm install --frozen-lockfile` in native Terminal before release; verify it exits successfully without changing the lockfile.
- [ ] Confirm production Clerk configuration, role revocation behavior, authentication, RBAC, account switching, and owner isolation in preview.
- [ ] Exercise SSRF cases against a controlled fixture, including redirects, private/link-local IPv4 and IPv6, DNS rebinding, decompressed size, timeout, and unsupported content types.
- [ ] Verify Upstash atomic limits under concurrency and approve rate/cost quotas. Production limits fail closed when Redis is unavailable.
- [ ] Approve privacy notice, data retention/deletion period, and Groq data handling.
- [ ] Configure monitoring and alerts for the API, database, Clerk, Groq, and rate-limit failures.
- [ ] Review Vercel duration/cold starts and database connection capacity under representative preview traffic.
- [ ] Run the read-only migration preflight, verify a backup and restore target, review migration SQL, then obtain separate approval before applying migrations.
- [ ] Verify deployed health/readiness, text/URL behavior, authentication, ownership isolation, admin authorization, rate limiting, and explicit `410 CAPABILITY_DISABLED` responses for disabled routes.
- [ ] Obtain owner approval for production environment, cost ceiling, release, migration, and deployment.

## Known implementation boundaries

- Article operations derive the user identity from Clerk and scope reads, lists, and deletes to that identity. Admin permissions use server-controlled Clerk metadata and fail closed on lookup errors.
- Analysis limits use atomic Upstash operations in production and fail closed when the service is unavailable. Configured production limits and cost quotas still require owner review.
- URL retrieval validates destinations and redirects and bounds response processing. The automated regression suite passes; production DNS/network behavior still requires deployment review.
- Sharing requests and public shared-report reads return `410 CAPABILITY_DISABLED`.
- `.env*` files are ignored except for sanitized examples; browser auth state, private evidence, keys, and local build outputs are excluded. Review every path before staging.

## GitHub release preparation

## V1.1 protected Preview candidate

- [ ] Review `V1_1_RELEASE_CANDIDATE_MANIFEST.txt`; stage only reviewed credential-free paths.
- [ ] Confirm branch is `feature/v1.1-verification`; never merge or auto-promote this branch to production.
- [ ] Configure a separate Vercel Preview project/environment with `TRUSTSHIELD_VERIFICATION_ENABLED=false` and `VERIFICATION_BUDGET_ATOMIC=false`.
- [ ] Run API/frontend typechecks, full regression suite, database guard tests, API bundle, frontend production build, and V1 boundary checks.
- [ ] Run `corepack pnpm install --frozen-lockfile`; do not regenerate the lockfile if unavailable or inconsistent.
- [ ] Complete isolated Neon/Upstash preflight, migration 0004 review/application, provider setup, and browser acceptance before enabling verification.
- [ ] Keep distributed telemetry, cache, retention scheduling, and cost metrics explicitly marked unavailable until shared infrastructure is validated.
- [ ] Roll back Preview by disabling flags, revoking Preview-only credentials, stopping the deployment, and restoring the isolated database snapshot.

No files are staged. The individually reviewed candidate paths, including intended deletions and both modified Vite configs, are listed in [`scripts/v1-release-files.txt`](../../scripts/v1-release-files.txt). `scripts/stage-v1-release.sh` validates the branch and worktree, stages only those paths, scans staged content, and does not commit or push. Do not run it until the frozen-lockfile check is complete.

The list is one path per line. Review the manifest whenever the candidate changes. It includes the two Vite configuration edits and all generated type changes/deletions as individual paths. Local credentials, private evidence, browser sessions, model weights, media, workers, and build output are excluded by policy and by the staging script's path checks.
