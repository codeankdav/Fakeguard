# Preview independent verification activation

Owner approved preview-only activation and three public test reports; production and both dirty Downloads worktrees must stay unchanged. No paid service use. Follow /private/tmp/trustshield-verification-readiness.md bounded scope.

State: IN_PROGRESS. Isolated checkout restored at deployed 421a2d7. Vercel secret variables cannot be exported via env run; no secret was logged. Read-only administrator readiness checks run in the preview instead.

Changes: budget claim extraction before Groq; bounded extraction timeout and truncated-output rejection; persist failed/empty verification outcomes with sanitized reasons; preserve claim-linked citations after reload; reject blocked HTML pages instead of treating stripped login text as corroboration; show nonsecret configuration, strict approved DB identity/TLS and schema readiness in existing admin UI. No flags or default budgets changed.

Validation: 65 Node regression tests, zero failures/skips; library/API/frontend typechecks, frontend build, API Vercel bundle, V1 boundary and diff whitespace checks passed. OpenAPI updated and generated clients regenerated. Existing tooltip/sheet sourcemap and large-bundle warnings remain. Self-review, not independent review. No factual accuracy percentage established.

Pending: deployed readiness, provider free-plan/quota confirmation (billing page requires login), live atomic budget and provider test, three public claims, persisted citations, final preview activation. No migration permitted without separate approval if schema is missing.
