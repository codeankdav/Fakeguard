# Complete expanded benchmark — December 30, 2026

Preview build `56c8dc1`, deployment `dpl_8VdA2QSSzoCNLT1Ahq8VLV9E6xBG` verified Ready and Preview before submission. All twelve frozen cases were retested on this single build after UTC reset; first nine remaining cases then first three. A stale-session German submission returned Unauthorized before report creation; refresh and authenticated service-health access restored the session. German repeat saved record 87, but no usable evidence was retrieved for newly extracted date-fronted Schabowski announcement. The original URL intake recovered. The earlier 9/9 development regression and 1/3 expanded pilot are from different builds.

| ID | Expected | Observed | Record | Evidence review |
|---|---|---|---:|---|
| H-T01 | supported | supported | 97 | [NASA](https://science.nasa.gov/mars/facts/), [Wikipedia](https://en.wikipedia.org/wiki/Mars), EarthSky returned; two cited publishers confirm moons |
| H-F01 | contradicted | insufficient | 98 | [Wikipedia](https://en.wikipedia.org/wiki/Speed_of_sound), only one source and freshwater rather than seawater comparison |
| H-M01 | mixed | mixed | 99 | [NASA](https://science.nasa.gov/venus/venus-facts/), [Wikipedia](https://en.wikipedia.org/wiki/Venus); hottest and second from Sun |
| H-T02 | supported | insufficient | 88 | [Wikipedia Heart](https://en.wikipedia.org/wiki/Heart) confirms four chambers; no second source |
| H-F02 | contradicted | contradicted | 89 | [Wikipedia](https://en.wikipedia.org/wiki/Sally_Ride), [History](https://www.history.com/articles/sally-ride-first-astronaut-sexism); first American woman, not first overall |
| H-M02 | mixed | mixed | 90 | [NASA Earth](https://science.nasa.gov/earth/facts/) confirms 23.9 hours and 365.25 days; unrelated medium-Earth-orbit context was not cited |
| H-T03 | supported | insufficient | 91 | [Wikipedia](https://en.wikipedia.org/wiki/Mount_Everest) supports elevation; National Geographic weather-station article does not substantiate comparison |
| H-F03 | contradicted | insufficient | 92 | [Wikipedia](https://en.wikipedia.org/wiki/Great_Barrier_Reef) refutes Brazil; second publisher missing |
| H-M03 | mixed | insufficient | 93 | [Wikipedia Blue](https://en.wikipedia.org/wiki/Blue) describes color, not blue whale; no citation |
| H-T04 | supported | supported | 94 | [PubChem](https://pubchem.ncbi.nlm.nih.gov/rest/pug/periodictable/JSON), [Wikipedia](https://en.wikipedia.org/wiki/Oxygen) confirm O and atomic number 8 |
| H-F04 | contradicted | insufficient | 95 | [NASA](https://www.nasa.gov/learning-resources/for-kids-and-students/what-was-the-apollo-program-grades-k-4/) gives 1969, [Wikipedia Apollo 11](https://en.wikipedia.org/wiki/Apollo_11) returned passage about commemoration rather than the landing |
| H-M04 | mixed | mixed | 96 | [NASA Mercury](https://science.nasa.gov/mercury/facts/) confirms orbit 88 days and rotation 59 days; Wikipedia disambiguation not cited |

Exact-label accuracy: 6/12 (50%). Supported 2/4, contradicted 1/4, mixed 3/4. Six abstentions; no opposite decisive or wrong mixed label. All 12 saved successfully and at least one readable source returned; 4/12 had 2+ distinct cited publishers (Mars, Sally Ride, Oxygen, Venus); Earth and Mercury valid mixed outcomes each cited one source covering both components. All 6 decisive / mixed outcomes correct. Nine remaining cases: 4/9 exact. German URL: record 87 saved, insufficient, zero retrieved sources. Existing free limits unchanged. No new production activity.

## Follow-up repair

Generalized date-fronted speaker detection (Unicode names), leading numbered mission subjects, descriptive color+noun phrases, institutional external-link discovery, official UNESCO site discovery from published infobox identifiers, elevation-property citation ranking, and dated event/phrase proximity when selecting bounded contiguous passages. No expected answers or benchmark-specific URL mappings encoded. Real local retrieval for the German extracted claim now finds Schabowski's direct contemporaneous-announcement account via Wikipedia and independent DW/FAZ; blue whale now retrieves NOAA Fisheries and the correct Wikipedia subject; reef now retrieves UNESCO's official site record and Wikipedia. Heart and sound remain especially difficult to corroborate with the bounded current free providers. Apollo may still depend on a source passage that dates the event rather than commemorations. Everest ranking now promotes sources specifically about height. Local retrieval results measure source availability and relevance, not verdict accuracy.

Fresh regression checks: 107 tests, 102 passed, five isolated integration skips, no failures; both API and frontend typechecks passed, git diff check passed. No production or budget changes. Existing worktree counts 148 and 11. Follow-up deployment and live targeted retests are separate from the frozen 12-case score.
