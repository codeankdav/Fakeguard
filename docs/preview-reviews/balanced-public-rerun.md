# Balanced public rerun and additional URL tests — 2026-12-28

The authenticated preview at source commit `3a35f69` was tested with all nine unchanged fixture inputs. Records 49–57 were saved and their verification panels and actual source passages inspected. The baseline was not changed while testing. The original benchmark scored 0/9 exactly; this fresh rerun scored 2/9 (22.2%).

| Claim | Expected | Record | Actual | Retrieved source review |
|---|---|---:|---|---|
| T01 Berlin Wall | supported | 49 | supported | Berlin government Bornholmer Straße and Wikipedia Fall of the Berlin Wall both describe the opening on 9 November 1989. |
| F01 Gold symbol | contradicted | 50 | insufficient | Wikipedia Gold explicitly lists Au. No second qualifying source. |
| M01 Sahara | mixed | 51 | contradicted | Geology.com and WorldAtlas describe polar deserts larger than Sahara; Wikipedia confirms largest hot desert. False conclusion correctly refuted; mixed label missing. |
| T02 Water boiling at standard pressure | supported | 52 | insufficient | Wikipedia Water explicitly states 100°C at one atmosphere. No second qualifying source. |
| F02 Olympics | contradicted | 53 | insufficient | Wikipedia 1896 Summer Olympics describes Athens selection; independent corroboration missing. |
| M02 Web and Internet | mixed | 54 | mixed | Wikipedia history of Web and USA Today 2019 anniversary describe 1989 invention and earlier Internet. NASA archive was irrelevant and not cited. |
| T03 Canada | supported | 55 | insufficient | Wikipedia Canada states second by total area; Statistics Canada immigration article was irrelevant. |
| F03 Pacific Ocean | contradicted | 56 | insufficient | Wikipedia Pacific Ocean identifies largest ocean; second publisher absent. |
| M03 Water and altitude | mixed | 57 | insufficient | Wikipedia Water states boiling at 100°C at sea level and decreasing with altitude. Second publisher absent. |

Exact-label accuracy 2/9; substantive decisive coverage 3/9; six abstentions, zero unavailable. No opposite supported/contradicted verdict was observed; Sahara's false conclusion was correctly rejected but classification did not preserve the true premise. The sample is small, known to development, and cannot measure generalization or training overfitting.

Additional URL tests on the same build:
- U01 NASA Webb launch release, https://science.nasa.gov/missions/webb/nasas-webb-telescope-launches-to-see-first-galaxies-distant-worlds/ — record 58 saved. Insufficient evidence; Wikipedia substantiated date and time, SpaceExplored did not provide the precise time. Submitted NASA publisher excluded.
- U02 German government's historical anniversary article, https://www.bundesregierung.de/breg-en/service/archive/archive/9-november-a-historically-signficant-date-411370 — submission did not save a record; fresh history verified. Local guarded extractor reproduced `SECTION_LISTING_NOT_ARTICLE` despite publicly readable article text.
- U03 CERN's birth of Web, https://home.cern/science/computing/the-birth-of-the-web — record 59 saved, insufficient evidence. Wikipedia Tim Berners-Lee supports 1989 at CERN, but second publisher was missing. Submitted CERN publisher excluded.

## Repairs

- The documented NIH PubChem public periodic-table API provides labelled element rows, with no user text transmitted to the endpoint. Only matching element names are selected deterministically. Local live retrieval found gold's Au symbol in PubChem and Wikipedia. No benchmark answer is embedded in code. HTTPS, DNS checks, no redirects, 128KB cap and one evidence reservation retained.
- Full proper-noun subject matching and size-property reference ranking prevent unrelated ocean garbage-patch articles displacing the ocean itself. Local retrieval found NOAA's Pacific size page and Wikipedia Pacific Ocean, both stating it is largest. NASA-only search remains restricted to relevant space topics.
- Explicit premise/conclusion assessments with valid claim-scoped source IDs distinguish mixed statements from false conclusions; no additional model call or increased token cap. Unsupported component citations cannot generate mixed status.
- Recognize publisher-specific article markup only for pages declaring article metadata, and assess listing characteristics within the article container. Local guarded extraction of the government article returned 6,847 characters; no paywall bypass.
- 101 local tests, 96 passed, 5 isolated integration tests skipped. Full API typechecking remains blocked by the pre-existing stale linked workspace database export, no new diagnostics. Diff check passed.

Remaining: live retests of revised paths, broader second-source coverage for pressure/altitude, Canada, Olympics, NASA and CERN. Retain the existing caps and abstain when decisive corroboration is missing. No production access or paid provider.

## Live follow-up on the repaired preview

Source commit `1e3bcc0`, deployment `dpl_9WipqJ1XNfAkget9oVRi6RPEaBbo`, Ready, canonical verification branch alias assigned. Signed-in browser saved and inspected these targeted independent results:

| Case | Record | Outcome | Actual cited evidence |
|---|---:|---|---|
| F01 | 60 | Contradicted (correct) | Public NIH/NCBI PubChem periodic-table row for gold, symbol Au, atomic number 79; Wikipedia Gold. |
| M01 | 61 | Mixed (correct) | WorldAtlas and Geology.com establish larger polar deserts; Wikipedia Sahara states largest hot desert. Explicit supported premise and contradicted conclusion. |
| F03 | 62 | Contradicted (correct) | NOAA Ocean Explorer's Pacific size page and Wikipedia Pacific Ocean both state largest ocean. |
| U02 | 63 | Insufficient evidence (URL retrieval repaired) | German government article saved successfully. Berlin government and Wikipedia confirm 9 November 1989, but precise elapsed duration in extracted claim was not independently substantiated. The report abstained. |
| M03 | 64 | Mixed (correct) | Wikipedia Water states boiling point at sea level and dependence on altitude. A single source covers both components; decisive supported/contradicted outcomes still require two independent publishers. |

Using the latest observed result for each of the nine cases across the two builds, six now match (6/9, 66.7%). This is a targeted development follow-up, not a fresh nine-case score for the final commit. Water standard pressure, Olympics and Canada remain inconclusive. All three additional public article URLs have now produced saved reports across the two builds; the central claims in all three remain insufficiently corroborated. The pre-specified full benchmark score for commit 3a35f69 remains 2/9. No further live reports were submitted because prior and current submissions together approach the existing daily estimated token ceiling at worst-case reservations. Neither caps nor flags were changed. Original worktree status counts remain 148 and 11; isolated recovery checkout contains only the authorized preview commits.
