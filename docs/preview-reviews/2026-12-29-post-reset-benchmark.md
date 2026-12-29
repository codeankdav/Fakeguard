# Post-reset authenticated preview benchmark — 2026-12-29

Preview alias resolved to Ready preview deployment `dpl_ENjhssJCGv35nuiVFiQhBiMHa2Jc` (commit `c9d2016`). Nine unchanged frozen claims tested sequentially in the authenticated browser after the UTC reset. All nine matched exact expected labels on this build (9/9, 100% development regression accuracy; three per class, all correct). No abstentions or wrong labels in the text set. This known development set cannot establish generalization.

| Case | Record | Expected / observed | Cited evidence inspected |
|---|---:|---|---|
| T01 | 67 | supported | [Berlin](https://www.berlin.de/landesdenkmalamt/denkmale/highlight-berliner-mauer/mauer-denkmale/bornholmer-strasse-649637.en.php), [Wikipedia](https://en.wikipedia.org/wiki/Fall_of_the_Berlin_Wall): border opening 9 Nov 1989 |
| F01 | 68 | contradicted | [NIH PubChem](https://pubchem.ncbi.nlm.nih.gov/rest/pug/periodictable/JSON), [Wikipedia](https://en.wikipedia.org/wiki/Gold): Au |
| M01 | 69 | mixed | [Geology.com](https://geology.com/records/largest-desert.shtml), [Wikipedia](https://en.wikipedia.org/wiki/Sahara): hot desert versus Antarctic polar desert |
| T02 | 70 | supported | [NIST](https://webbook.nist.gov/cgi/cbook.cgi?Name=water&Units=SI&Mask=4), [Wikipedia](https://en.wikipedia.org/wiki/Water): approximately 100°C at standard pressure |
| F02 | 71 | contradicted | [Olympedia](https://www.olympedia.org/editions/1), [Wikipedia](https://en.wikipedia.org/wiki/1896_Summer_Olympics): Athens in 1896 |
| M02 | 72 | mixed | [Vox](https://www.vox.com/2019/3/12/18260709/30th-anniversary-world-wide-web-google-doodle-history), [USA Today](https://www.usatoday.com/story/tech/news/2019/03/12/world-wide-web-turns-30-berners-lee-contract-thoughts-internet/3137726002/), [Wikipedia](https://en.wikipedia.org/wiki/World_Wide_Web): Web 1989, Internet earlier |
| T03 | 73 | supported | [World Bank](https://api.worldbank.org/v2/country/all/indicator/AG.SRF.TOTL.K2?format=json&date=2023%3A2024&per_page=600), [Wikipedia](https://en.wikipedia.org/wiki/Canada): second by area; WDI has a different definition and reporting coverage, so values should not be equated |
| F03 | 74 | contradicted | [NOAA](https://oceanexplorer.noaa.gov/ocean-fact/pacific-size/), [Wikipedia](https://en.wikipedia.org/wiki/Pacific_Ocean): Pacific largest |
| M03 | 75 | mixed | [NIST](https://webbook.nist.gov/cgi/cbook.cgi?Name=Water&Units=SI&Mask=4), [Wikipedia](https://en.wikipedia.org/wiki/Water): sea-level boiling point, lower at altitude |

## URL outcomes on same build

- [NASA Webb](https://science.nasa.gov/missions/webb/nasas-webb-telescope-launches-to-see-first-galaxies-distant-worlds/), record 76: saved, insufficient evidence. [Wikipedia](https://en.wikipedia.org/wiki/James_Webb_Space_Telescope) confirms launch date/time, rocket and location; BBC pre-launch article and SpaceExplored follow-up do not corroborate precise time. No second cited publisher for full claim.
- [CERN Web](https://home.cern/science/computing/the-birth-of-the-web), record 77: saved, supported; [History.com](https://www.history.com/this-day-in-history/april-30/world-wide-web-launches-in-public-domain) and [Wikipedia](https://en.wikipedia.org/wiki/World_Wide_Web) confirm Berners-Lee's 1989 work at CERN. MDN provides background.
- [German government anniversary](https://www.bundesregierung.de/breg-en/service/archive/archive/9-november-a-historically-signficant-date-411370), record 78: saved, insufficient evidence. Berlin government and Wikipedia confirm fall date, but not exact elapsed construction-to-fall duration.

URL extraction 3/3 (100%), decisive corroboration 1/3 (33.3%), 2 justified abstentions. Prior full run 2/9; targeted cross-build follow-ups 6/9. Current full run 9/9. Inspection of expanded saved passages confirms the relevant source links and evidence content; external source passages are not reproduced here. The two remaining URL deficiencies concern incidental details being bundled with the central claim. No evidence rules or budgets changed. Admin usage counters show incomplete inference telemetry, so actual remaining free quota cannot be established from those counters.

Local follow-up: refine generic single-claim extraction instructions to select headline-centered assertions, preserve essential dates and qualifications, avoid bundling independently checkable incidental precision. Also display exact stored verification counts without count-up animation (transient zero and partial counts were visible on report load). These changes require fresh tests and preview validation; the 9/9 benchmark belongs to the original build only.

Fresh local follow-up verification: 87 tests, 82 passed and 5 isolated integration skips, zero failures; frontend typecheck and Vite production build passed (existing large chunk warning). API typecheck passed after repairing only isolated checkout dependency links and building local referenced TypeScript packages. `git diff --check` passed. Original dirty tree counts remain 148 and 11. The source changes are separate from the measured benchmark and require targeted URL validation after deployment.

## Targeted preview follow-up

Commit `01a9243`, deployment `dpl_36kGC3UhfdHsFKQqsaJ6vC5xmAZ1` Ready, branch alias assigned. NASA record 79 remained insufficient: only Wikipedia corroborated exact time. German government record 80 yielded mixed, but the model incorrectly treated the intended next-day implementation as direct contradiction of a claim about the announcement. Both cited passages support the fall date; the distinction between an announcement and actual implementation must be respected. Exact counts rendered correctly on the new reports. This is a targeted follow-up, so it does not change the 9/9 single-build baseline.

Second repair: rank dated event citations with publication dates near the event ahead of advance planning reports; clarify adjudication distinction between an announced schedule and the actual schedule. Added a regression for publication-date ranking. 88 tests, 83 passed, five isolated integration skips, zero failures; API typecheck and diff check passed. No budget or evidence thresholds changed.
