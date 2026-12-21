# V1.1 history recovery and evidence grounding

Scope explicitly authorized by owner: fix history, improve result reliability, test, deploy updated preview. Isolated checkout used; main multimodal worktree untouched. No security gates, credentials, provider activation, production resources or database schema changed.

## Findings and implementation
- Previous live history failure recovered after reload; exact upstream cause was not captured. Existing UI had one retry, no recovery button, and hid cached records after background refresh errors.
- History now retries temporary failures up to three times with bounded backoff, does not retry permanent authentication/permission errors, preserves owner-keyed cached records with stale-data notice, offers manual retry, and provides accessible loading/error messages.
- Evidence notes now must match actual submitted text after Unicode/whitespace normalization. Changed numbers, negation, invented facts, and title-only excerpts are discarded. Labels explicitly distinguish submitted passages from independent corroboration. Temperature is zero; prompt preserves attribution and language. Truncated completions are rejected.
- New URL reports retain the bounded extracted text for later inspection; old reports are not rewritten.
- Verification no longer counts the same host twice because publisher labels differ. Mixed outcomes require valid citations; rejected decisive outcomes no longer retain a misleading decisive rationale. Empty-evidence summary counts now agree with claim assessments.
- Host distinction is not proof of independent editorial ownership. Semantic entailment and overall factual accuracy still require independently labeled evaluation and usable evidence retrieval. No accuracy percentage claimed; gates remain unchanged.

## Fresh validation
- 58 Node regression tests passed; zero failures/skips. Includes QueryClient transient failure recovery, stale-cache preservation, owner separation, auth/cancellation non-retry, bounded delay; English/Hindi source grounding; six-case adjudication matrix and empty-evidence count check. These are synthetic/mocked regression checks, not a live factual accuracy benchmark.
- Workspace typecheck, frontend build, API Vercel build, V1 boundary validator, git diff --check: passed, exit 0.
- Existing source-map warnings and large frontend/API bundle warnings remain.
- Source self-review completed. Browser/live preview validation pending deployment.
