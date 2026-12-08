# V1 API contract

## Supported

- `GET /api/healthz`: process liveness.
- `GET /api/readyz`: database check and production configuration readiness; response omits credentials.
- `POST /api/articles`: authenticated synchronous text or URL assessment. JSON body supports optional `title` and one of `content` (up to 12,000 chars) or `url` (up to 2,048 chars). URL retrieval is limited to public HTTP(S) destinations, bounded time/bytes/redirects, then shares the same Groq inference path as submitted text. Response `201` stores an owner-bound article report.
- `GET /api/articles`, `GET /api/articles/:id`, `DELETE /api/articles/:id`: authenticated owner-scoped history/detail/deletion.
- `GET /api/me`: authenticated user ID and server-resolved role/permissions.
- `GET /api/admin/overview`, `/activity`, `/users`, `/system-health`, and `/audit-logs`: admin-only aggregate investigation counts, date-filtered activity, pseudonymous account references with Clerk-resolved roles, dependency status, and searchable audit events. The account directory returns the most recent 500 distinct accounts with saved investigations. Every route is protected by server-trusted Clerk metadata and permission checks. Responses omit submitted article content, raw Clerk IDs, credentials, and provider connection details.
- Service states distinguish active Neon DB checks from cached, bounded read-only Clerk, Groq, and Redis probes (`healthy`, `unavailable`, or `not_configured`). Request/inference latency, failures, and rate-limit denials are emitted as structured platform logs. Aggregate usage and resource telemetry remain `unavailable` because V1 has no durable queryable global telemetry store.

## Disabled

- `POST /api/articles/:id/share` and `GET /api/articles/shared/:shareToken` return HTTP 410 with `CAPABILITY_DISABLED`; report sharing controls are removed from the interface.
- `/api/analyses` and descendants, `/api/uploads` and descendants return HTTP 410 with `CAPABILITY_DISABLED`.
- No media tasks are accepted, no task dispatcher or background worker is mounted or started, and no Python, Docker, Supabase media storage, or model service is used.
- Image, audio, and video are presented in the UI as Coming Soon.

## Evidence semantics

The `verdict` and `confidenceScore` fields are model-generated, unverified impressions retained for legacy API compatibility. The UI labels them as model output and uncalibrated score. They are not factual verification, calibrated probability, or a definitive authenticity finding. The report explains the model limitations and does not expose aggregate real/fake statistics.
