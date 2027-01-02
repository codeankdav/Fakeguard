import { load } from "cheerio";
import { safeFetchText } from "../../lib/safe-fetch.ts";
import type { SearchResult } from "./types.ts";

const NIST_ORIGIN = "https://webbook.nist.gov";
const WORLD_BANK_ORIGIN = "https://api.worldbank.org";
const SURFACE_AREA_INDICATOR = "AG.SRF.TOTL.K2";
const userAgent = "TrustShield/1.1 (+https://github.com/codeankdav/Fakeguard)";

// Published navigation links from NASA Science's planetary reference pages.
// These identify public reference documents; no conclusions or values are encoded.
const PLANET_FACT_PATHS: Record<string, string> = {
  mercury: '/mercury/facts/', venus: '/venus/venus-facts/', earth: '/earth/facts/', mars: '/mars/facts/',
  jupiter: '/jupiter/jupiter-facts/', saturn: '/saturn/facts/', uranus: '/uranus/facts/', neptune: '/neptune/neptune-facts/',
};
export function planetReferenceCandidate(claim: string): SearchResult | undefined {
  const subject = claim.match(/^\s*(?:the planet\s+)?(Mercury|Venus|Earth|Mars|Jupiter|Saturn|Uranus|Neptune)\b/i)?.[1];
  if (!subject || !/\b(?:planet|moon|moons|satellite|satellites|orbit|orbits|orbital|rotation|rotates|temperature|hottest|coldest|atmosphere|diameter|mass|surface|gravity|rings|axis|axial)\b/i.test(claim)) return undefined;
  if (/\b(?:launched|landed|mission|spacecraft|rocket|astronaut|announced)\b/i.test(claim)) return undefined;
  const path = PLANET_FACT_PATHS[subject.toLowerCase()];
  if (!path) return undefined;
  return { url: new URL(path, 'https://science.nasa.gov').href, publisher: 'NASA Science', title: `${subject} facts` };
}

// Use the country's published metadata; the claimed city is never encoded as evidence.
export function capitalCountry(claim: string): { code: string; name: string } | undefined {
  const name = claim.match(/\b(?:national\s+)?capital(?:\s+city)?\s+of\s+(?:the\s+)?([\p{L}][\p{L} \-]{1,80}?)(?=[.!?,;]|$)/iu)?.[1]?.trim();
  if (!name) return undefined;
  const regions = new Intl.DisplayNames(['en'], {type:'region', fallback:'none'});
  for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
    const code = String.fromCharCode(a,b);
    const region = regions.of(code);
    if (region && region.toLowerCase() === name.toLowerCase()) return {code, name:region};
  }
  return undefined;
}

export function extractWorldBankCapital(body: string, country: {code:string;name:string}): string {
  const parsed = JSON.parse(body);
  const row = Array.isArray(parsed) && Array.isArray(parsed[1]) && parsed[1].length === 1 ? parsed[1][0] : undefined;
  if (!row || row.iso2Code !== country.code || typeof row.name !== 'string' || typeof row.capitalCity !== 'string' || !row.capitalCity.trim()) return '';
  return `World Bank country metadata: ${row.name} (${row.iso2Code}). Capital city: ${row.capitalCity}.`;
}

// Public institutional reference documents cover broad subject areas. They supply
// candidate locations only; evidence still comes from a guarded live fetch.
const INSTITUTIONAL_REFERENCES = [
  {subject:/\b(?:octopus|octopuses|octopi)\b/i, url:'https://www.nwf.org/Home/Educational-Resources/Wildlife-Guide/Invertebrates/Octopuses',title:'Octopus wildlife guide',publisher:'National Wildlife Federation'},
  {subject:/\bUnited Nations\b/i, url:'https://www.un.org/about-us',title:'United Nations organizational reference',publisher:'United Nations'},
  {subject:/\bDeclaration of Independence\b/i, url:'https://www.archives.gov/milestone-documents/declaration-of-independence',title:'Declaration of Independence archival record',publisher:'National Archives'},
];
export function isInstitutionalReference(url:string): boolean {
  return INSTITUTIONAL_REFERENCES.some(reference => reference.url === url);
}

export function structuredCandidates(claim: string): SearchResult[] {
  const candidates: SearchResult[] = INSTITUTIONAL_REFERENCES.filter(reference=>reference.subject.test(claim)).map(({url,title,publisher})=>({url,title,publisher}));
  const country = capitalCountry(claim);
  if (country) candidates.push({url:`${WORLD_BANK_ORIGIN}/v2/country/${country.code}?format=json`,publisher:"World Bank country metadata",title:`${country.name} country metadata`});
  const planet = planetReferenceCandidate(claim);
  if (planet) candidates.push(planet);
  if (/\b(?:normal boiling point|standard atmospheric pressure|one atmosphere|sea level)\b/i.test(claim)) {
    const name = claim.match(/\bboiling point of\s+([a-z]+(?:\s+[a-z]+){0,2})\s+(?:is|at|equals)\b/i)?.[1]
      ?? claim.match(/\b([a-z]+)\s+boils?\s+at\b/i)?.[1];
    if (name && name.length <= 60) {
      const url = new URL("/cgi/cbook.cgi", NIST_ORIGIN);
      url.search = new URLSearchParams({ Name: name, Units: "SI", Mask: "4" }).toString();
      candidates.push({ url: url.href, publisher: "NIST Chemistry WebBook", title: "Public normal boiling-point data" });
    }
  }
  if (/\b(?:country|countries|nation|nations)\b/i.test(claim) && /\b(?:area|size)\b/i.test(claim) && /\b(?:largest|smallest|ranked|rank|ranking)\b/i.test(claim) && !/\bland area alone\b/i.test(claim)) {
    const year = new Date().getUTCFullYear() - 2;
    const url = new URL(`/v2/country/all/indicator/${SURFACE_AREA_INDICATOR}`, WORLD_BANK_ORIGIN);
    url.search = new URLSearchParams({ format: "json", date: `${year-1}:${year}`, per_page: "600" }).toString();
    candidates.push({ url: url.href, publisher: "World Bank World Development Indicators", title: "Surface area (sq. km) by reporting economy" });
  }
  return candidates;
}

export function olympicEditionUrl(source: string, claim: string): string | undefined {
  if (!/\b(?:Olympics|Olympic Games|Olympiad)\b/i.test(claim) || !/\b(?:held|host|hosted|location|city|first|inaugural)\b/i.test(claim)) return undefined;
  const url = new URL(source);
  const edition = url.pathname.match(/^\/editions\/(\d+)(?:\/|$)/)?.[1];
  if (url.protocol !== "https:" || url.hostname !== "www.olympedia.org" || url.username || url.password || url.port || !edition) return undefined;
  return `https://www.olympedia.org/editions/${edition}`;
}

export function extractNistBoilingPoint(html: string): string {
  const $ = load(html);
  const title = $("title").text().trim().slice(0, 120);
  const row = $("tr").toArray().map(element => $(element).find("td").toArray().map(cell => $(cell).text().replace(/\s+/g," ").trim())).find(cells => cells[0] === "Tboil" && cells[2] === "K" && /^\d+(?:\.\d+)?(?: ± \d+(?:\.\d+)?)?$/.test(cells[1] ?? ""));
  if (!title || !row) return "";
  const kelvin = Number(row[1].split(" ")[0]);
  return `NIST Chemistry WebBook, ${title}. Normal boiling point (Tboil): ${row[1]} K. Converted from Kelvin to Celsius: ${(kelvin - 273.15).toFixed(2)} °C (central value). Method: ${row[3] ?? ""}. ${row[5] ?? ""}`;
}

export function extractOlympicEdition(html: string): string {
  const $ = load(html);
  const title = $("h1").first().text().trim();
  const facts = $("tr").toArray().map(element => $(element).find("th,td").toArray().map(cell=>$(cell).text().replace(/\s+/g," ").trim()).join(": ")).filter(row => /^(?:Host city|Number and Year|Competition dates|Opening ceremony)\b/i.test(row));
  const overview = $("h2").filter((_, element)=>$(element).text().trim()==="Overview").first().nextUntil("h2").filter("p").toArray().map(element => $(element).text().replace(/\s+/g," ").trim());
  if (!title || !facts.some(row=>row.startsWith("Host city"))) return "";
  return [title,...facts,...overview].join("\n").slice(0, 12000);
}

type AreaRow = { country?: {id?: string; value?: string}; indicator?: {id?: string}; date?: string; value?: number | null; countryiso3code?: string };
export function extractWorldBankArea(body: string, claim: string): string {
  const parsed = JSON.parse(body) as [{pages?:number}, AreaRow[]];
  if (!Array.isArray(parsed) || parsed[0]?.pages !== 1 || !Array.isArray(parsed[1]) || parsed[1].length > 600) return "";
  const regionNames = new Intl.DisplayNames(["en"], {type:"region", fallback:"none"});
  const rows = parsed[1].filter(row => row.indicator?.id===SURFACE_AREA_INDICATOR && typeof row.value==="number" && Number.isFinite(row.value) && row.value>0 && typeof row.country?.id === "string" && /^[A-Z]{2}$/.test(row.country.id) && !["EU","UN","EZ","QO"].includes(row.country.id) && Boolean(regionNames.of(row.country.id)) && typeof row.country.value==="string" && /^\d{4}$/.test(row.date??""));
  const years = [...new Set(rows.map(row=>row.date!))].sort().reverse();
  const ranked = years.map(year=>rows.filter(row=>row.date===year).sort((a,b)=>b.value!-a.value!)).find(list=>list.length>=180);
  if (!ranked) return "";
  const normalized = ` ${claim.toLowerCase().replace(/[^a-z0-9]+/g," ")} `;
  const subject = ranked.find(row=>normalized.includes(` ${row.country!.value!.toLowerCase().replace(/[^a-z0-9]+/g," ")} `));
  if (!subject) return "";
  const index = ranked.indexOf(subject);
  const selected = [...new Set([...ranked.slice(0,5),subject])];
  return [`World Bank WDI ${SURFACE_AREA_INDICATOR}, Surface area (sq. km), ${subject.date}. Rank calculated among ${ranked.length} reporting countries and territories using the same year, excluding regional aggregates. This indicator can differ from national geographic-area definitions; missing economies are not ranked.`, ...selected.map(row=>`${ranked.indexOf(row)+1}. ${row.country!.value}: ${row.value} sq. km`)].join("\n");
}

export async function fetchStructuredEvidence(url: string, claim: string, signal?: AbortSignal): Promise<{url:string;contentType:string;body:string}|undefined> {
  const parsed = new URL(url);
  const nist = parsed.origin === NIST_ORIGIN && parsed.pathname === "/cgi/cbook.cgi" && parsed.searchParams.get("Mask")==="4" && parsed.searchParams.get("Units")==="SI" && /^[a-z]+(?:\s+[a-z]+){0,2}$/i.test(parsed.searchParams.get("Name")??"");
  const bank = parsed.origin === WORLD_BANK_ORIGIN && parsed.pathname === `/v2/country/all/indicator/${SURFACE_AREA_INDICATOR}` && parsed.searchParams.get("format")==="json" && parsed.searchParams.get("per_page")==="600" && /^\d{4}:\d{4}$/.test(parsed.searchParams.get("date")??"");
  const country = capitalCountry(claim);
  const capital = Boolean(country && parsed.origin === WORLD_BANK_ORIGIN && parsed.pathname === `/v2/country/${country.code}` && parsed.searchParams.get("format") === "json");
  const olympic = olympicEditionUrl(url,claim) === url;
  if (!nist && !bank && !olympic && !capital) return undefined;
  const response = await safeFetchText(url,{signal,maxRedirects:0,timeoutMs:5000,maxBytes:bank?1024*1024:512000,allowedContentTypes:bank||capital?["application/json"]:["text/html"],userAgent});
  const body = capital && country ? extractWorldBankCapital(response.body,country) : nist ? extractNistBoilingPoint(response.body) : bank ? extractWorldBankArea(response.body,claim) : extractOlympicEdition(response.body);
  return {url:response.url,contentType:"text/plain",body};
}
