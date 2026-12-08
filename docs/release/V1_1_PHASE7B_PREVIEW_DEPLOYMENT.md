# Protected Vercel Preview deployment

Preparation only. Do not deploy or enable live verification without owner approval.

1. Create a dedicated Vercel Preview project/environment, separate from production and V1. Use a dedicated Clerk Preview instance or explicitly approved test tenant.
2. Attach a disposable Neon database/role and separate Upstash Redis namespace. Never reuse the local `.env` pooler or `.env.preview` Redis values until isolation is proven.
3. Configure server-only Preview variables: `DATABASE_URL_UNPOOLED`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, and a dedicated `TRUSTSHIELD_REDIS_NAMESPACE` such as `preview-v11`. Add `GROQ_API_KEY`, `GROQ_MODEL`, `GOOGLE_FACT_CHECK_API_KEY`, optional `BRAVE_SEARCH_API_KEY`, `ALLOWED_ORIGINS`, and `PUBLIC_APP_URL` only when approved. Never use `VITE_*` for secrets. The namespace must be lowercase, 3–48 characters, start with a letter, and must not be `v1`, `all`, or `flush`.
4. Baseline Preview with `TRUSTSHIELD_VERIFICATION_ENABLED=false`, `VERIFICATION_BUDGET_ATOMIC=false`, and `TRUSTSHIELD_BRAVE_ENABLED=false`. Run the protected migration preflight only.
5. After snapshot, checksum review, and Redis isolation approval, apply migration `0004` only to the disposable database. Validate owner retrieval, cross-user 404, deletion cascade, atomic concurrent budgets, provider failures, and browser fixtures.
6. Only after all checks pass may the owner set `VERIFICATION_BUDGET_ATOMIC=true` and then enable verification for the isolated Preview. Production remains disabled.

Rollback: disable verification and atomic budget flags, revoke Preview-only provider and Redis credentials, stop the Preview deployment, and restore the disposable database snapshot. Do not run rollback SQL against production.
