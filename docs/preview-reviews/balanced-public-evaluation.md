# Balanced public claim evaluation — 2026-12-28

## Scope

All nine fixtures in `fixtures/verification/balanced-public-cases.json` were submitted using the signed-in Preview UI at commit `d04d639` (deployment `dpl_GZKQEuuXDngvJUZvK3eLWWmALgtJ`). Each saved record was opened and its actual evidence inspected. The final submission initially returned to the intake without a saved record; the history refresh confirmed eight additions, and one retry saved record 44. No paid service, production resource, or additional report row was used. The older record 35 was excluded from this run.

The origin fix uses exact HTTPS Vercel-provided preview deployment and branch hostnames. It retains the explicit configured allowlist, rejects arbitrary Vercel hosts and does not extend production's origin set. The nine successful submissions prove the original rejection was resolved on this preview. Earlier configuration-only repairs had failed; the precise prior runtime mismatch was not independently observable.

## Actual persisted results

| Case | Expected | Report | Observed | Retrieved evidence review |
|---|---|---:|---|---|
| T01 Berlin Wall | supported | 36 | insufficient evidence | Wikipedia Fall of the Berlin Wall, directly describes opening that evening. Second publisher unavailable. |
| F01 Gold symbol | contradicted | 37 | insufficient evidence | Wikipedia Gold explicitly identifies Au. No second usable publisher. |
| M01 Sahara | mixed | 38 | contradicted | Wikipedia Sahara and geology.com largest-desert article cited. They establish largest hot desert and larger polar deserts; travel blog also corroborates. Conclusion is correctly refuted, but the mixed label is missing. |
| T02 Standard pressure | supported | 39 | insufficient evidence | Wikipedia Water explicitly describes 100°C at one atmosphere. No second usable publisher. |
| F02 1896 Olympics | contradicted | 40 | insufficient evidence | Wikipedia 1896 Summer Olympics describes Athens selection and Paris 1900 proposal. No second usable publisher. |
| M02 Web/Internet | mixed | 41 | partial (insufficient, unavailable) | Wikipedia World Wide Web states 1989; USA Today 2019 anniversary article states Internet preceded the Web. Second extracted claim has no evidence attached. |
| T03 Canada | supported | 42 | insufficient evidence | Wikipedia Canada explicitly identifies second by total area and fourth by land area. No second usable publisher. |
| F03 Pacific | contradicted | 43 | insufficient evidence | Wikipedia Pacific Ocean identifies it as largest; Independent garbage-patch article is irrelevant to area comparison. |
| M03 Altitude | mixed | 44 | unavailable (two claims) | Wikipedia Boiling passage directly addresses pressure and altitude; NASA 2020 page states 100°C without pressure qualification, NASA 2021 page is irrelevant. Adjudication budget refused; no verdict. |

All nine had at least one relevant retrieved passage. Six reports abstained with insufficient evidence, one was partial, one had no adjudication, and one issued a decisive contradicted label. Strict expected-label match is 0/9 (0%). Decisive report coverage is 1/9 (11.1%); the only decisive result correctly refuted the false Sahara conclusion but lacked the expected mixed label. Accuracy among decisive exact labels is 0/1; this tiny, deliberately constructed set cannot establish generalization, overfitting, model calibration or production readiness. No unsupported affirmative verdict was observed. Truth sources and their original reference links are in the fixture; retrieved sources are distinct from those pre-specified references.

## Follow-up corrections

- Preserve a short single-sentence dependent conclusion verbatim when extraction splits it. Explicitly instruct the adjudicator to use mixed for supported premises plus contradicted conclusions, and preserve mixed aggregate outcomes for opposed decisive subclaims.
- Restrict automatic NASA lookup to relevant ranked citation titles, and prefer institutional citations within the candidate scoring. Existing two-independent-source requirement remains enforced. This cannot guarantee a publisher will return readable pages.
- Reserve adjudication capacity before evidence retrieval, within the existing 8 reservations / 12,000 estimated tokens per report and 500 requests / 250,000 estimated tokens per UTC day. The precise reason for record 44's budget refusal (global or report limit) is unconfirmed, so the caps remain unchanged. Pre-reservation conservatively consumes an estimate even if the retrieval returns no usable passage.
- Invalidate the authenticated account's history query on successful submission. Before refresh, dashboard history displayed only 32 records even after eight new reports. Refresh showed 37; the ninth was saved subsequently.
- No further live inference during this run after the adjudication budget refusal. The follow-up build requires a fresh authorized benchmark when the existing budget allows it. No training data or fixture answer is injected into retrieval or model prompts.

Local security and verification tests: 66 cases, 61 passed, 5 isolated integration cases skipped, 0 failures. Tests cover exact preview origin, unrelated origin rejection, production isolation, subject fallback, compound extraction and budget ordering. Local frontend typecheck passed. Full local API typecheck is obstructed by dependency links to a prior checkout whose workspace DB export is stale; fresh deployment build provides separate evidence. Security gates are not closed.
