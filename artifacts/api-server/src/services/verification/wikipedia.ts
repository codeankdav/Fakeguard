import { capitalCountry } from "./structured-public.ts";
import { VerificationProviderError, type SearchProvider, type SearchResult } from './types.ts';

// Fixed public endpoint, no credentials, redirects or model-selected hosts.
const API = 'https://en.wikipedia.org/w/api.php';
async function wikipediaJson(params: Record<string,string>, signal?: AbortSignal): Promise<any> {
 const url=new URL(API); for(const [key,value] of Object.entries({...params,format:'json',formatversion:'2'}))url.searchParams.set(key,value);
 try {
  const response=await fetch(url,{redirect:'error',headers:{accept:'application/json','user-agent':'TrustShield/1.1 (https://github.com/codeankdav/Fakeguard)'},signal:signal?AbortSignal.any([signal,AbortSignal.timeout(5000)]):AbortSignal.timeout(5000)});
  if(!response.ok)throw new VerificationProviderError(response.status===429?'QUOTA_EXHAUSTED':'PROVIDER_FAILURE','Public encyclopedia request failed.');
  if(!response.body)throw Error();
  const reader=response.body.getReader(); const chunks:Uint8Array[]=[];let size=0;
  try{while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>512000){await reader.cancel();throw Error();}chunks.push(part.value);}}finally{reader.releaseLock();}
  const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if(!body||typeof body!=='object'||body.error)throw Error();return body;
 }catch(error){if(error instanceof VerificationProviderError)throw error;throw new VerificationProviderError('PROVIDER_FAILURE','Public encyclopedia response unavailable.');}
}
// Rank citations using their title and the nearby text they actually reference.
// Wikitext is untrusted discovery metadata; only the guarded fetch supplies evidence.
const STOP_WORDS = new Set(['the','and','from','with','that','was','are','has','have','this','into','were','will','been','for','its','can','only']);
function terms(text: string): Set<string> {
  return new Set(text.toLowerCase().split(/[^a-z0-9]+/).filter(word => (word.length >= 3 || /^\d+$/.test(word)) && !STOP_WORDS.has(word)).map(word => word.length > 5 && !/^\d+$/.test(word) ? word.slice(0,5) : word));
}
// Preserve claim qualifiers such as rankings, dates and quantitative comparisons.
export function claimQualifiers(text: string): Set<string> {
  const ordinals: Record<string,string> = {first:"1st",second:"2nd",third:"3rd",fourth:"4th",fifth:"5th",sixth:"6th",seventh:"7th",eighth:"8th",ninth:"9th",tenth:"10th"};
  return new Set((text.toLowerCase().match(/\b(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+(?:st|nd|rd|th)?|largest|smallest|longest|shortest|highest|lowest|greater|smaller)\b/g) ?? []).map(word=>ordinals[word]??word));
}
function overlap(a: Set<string>, b: Set<string>): number { return [...a].filter(word=>b.has(word)).length; }
function citationField(ref: string, field: string): string {
  return ref.match(new RegExp(`(?:^|\\|)\\s*${field}\\s*=\\s*([^|}\\n]+)`, 'i'))?.[1]?.trim() ?? '';
}
export function publisherDomain(hostname: string): string {
  const labels = hostname.toLowerCase().replace(/\.$/, '').split('.');
  const suffix = labels.slice(-2);
  const compound = suffix[1]?.length === 2 && ['co','com','gov','gouv','ac','edu','org','net'].includes(suffix[0]);
  return labels.slice(-(compound ? 3 : 2)).join('.');
}
export function rankCitationCandidates(wikitext: string, claim: string): Array<SearchResult & { score: number }> {
  const expected = terms(claim);
  const qualifiers = claimQualifiers(claim);
  const candidates: Array<SearchResult & { score: number }> = [];
  for (const match of wikitext.matchAll(/<ref\b[^>]*>([\s\S]*?)<\/ref>/gi)) {
    const ref = match[1];
    if (ref.length > 10000) continue;
    const external = ref.match(/\[(https?:\/\/[^\s\]]+)\s+([^\]]+)\]/i);
    const raw = citationField(ref, 'url') || external?.[1];
    const title = (citationField(ref, 'title') || external?.[2] || '').replace(/[\[\]{}']/g, '').slice(0,500);
    if (!raw || !title || /\burl-status\s*=\s*dead\b/i.test(ref)) continue;
    try {
      const url = new URL(raw);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port || url.pathname === '/' || raw.length > 2000) continue;
      if (/\.(pdf|jpg|jpeg|png|zip|mp4)$/i.test(url.pathname) || /(^|\.)(wikipedia\.org|wikimedia\.org|archive\.org)$/.test(url.hostname)) continue;
      // Upgrade legacy citation links to HTTPS. The guarded fetch still validates every redirect.
      url.protocol = 'https:'; url.hash = '';
      const titleOverlap = overlap(expected, terms(title + ' ' + decodeURIComponent(url.pathname)));
      const context = wikitext.slice(Math.max(0, match.index! - 650), match.index!);
      const contextOverlap = overlap(expected, terms(context.replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, ' ')));
      if (titleOverlap < 2 && contextOverlap < Math.min(4, expected.size)) continue;
      const institutional = /\.(gov|gov\.[a-z]{2}|gouv\.[a-z]{2}|edu|ac\.[a-z]{2}|int)$/.test(url.hostname);
      const planning = /\b(target|planned|schedule|scheduled|prelaunch|upcoming|delay|delayed|postponed|expected)\b/i.test(title);
      const qualifierOverlap = overlap(qualifiers, claimQualifiers(title));
      // A title about the measured property is more relevant than a title about an unrelated aspect of the same subject.
      const sizeClaim = /\b(?:area|size|largest|smallest|bigger|smaller)\b/i.test(claim);
      const sizeTitle = /\b(?:area|size|square|how big|how large|geographic|geography)\b/i.test(title);
      const elevationClaim = /\b(?:elevation|sea level|highest summit|highest peak|highest mountain|tallest mountain)\b/i.test(claim);
      const elevationTitle = /\b(?:highest|tallest)\s+(?:mountain|peak|summit)\b|\b(?:elevation|height|measure height)\b/i.test(title);
      const incidentalTitle = /\b(?:weather station|camp|garbage|migration|climbers?)\b/i.test(title);
      const propertyBonus = (sizeClaim && sizeTitle ? 8 : 0) + (elevationClaim && elevationTitle ? 30 : 0) - (elevationClaim && incidentalTitle ? 16 : 0);
      // Publication dates are discovery metadata, not evidence. Favor contemporaneous
      // reporting of a dated event over reports written before the event occurred.
      const claimDate = claim.match(/\b(?:\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4}|(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4})\b/i)?.[0];
      const eventTime = claimDate ? Date.parse(claimDate) : NaN;
      const publicationTime = Date.parse(citationField(ref, 'date'));
      const datedEvent = /\b(?:launched|landed|opened|fell|occurred|took place|held|announced|signed|won)\b/i.test(claim);
      const daysFromEvent = (publicationTime - eventTime) / 86400000;
      const publicationBonus = datedEvent && Number.isFinite(daysFromEvent)
        ? daysFromEvent < 0 ? -16 : daysFromEvent <= 7 ? 16 : 0
        : 0;
      const score = titleOverlap * 4 + contextOverlap * 2 + qualifierOverlap * 12 + propertyBonus + publicationBonus + (institutional ? 6 : 0) - (planning ? 8 : 0);
      candidates.push({url:url.href,title,publisher:url.hostname,score});
    } catch { continue; }
  }
  // UNESCO's public site identifier in an infobox is only a discovery pointer.
  // The institutional record itself must be fetched and supports no automatic verdict.
  const heritage = wikitext.match(/\{\{Infobox UNESCO World Heritage Site\b([\s\S]{0,3000}?)(?=\n\}\})/i)?.[1];
  if (heritage) {
    const id = citationField(heritage, 'ID');
    const name = citationField(heritage, 'name');
    if (/^\d{1,6}$/.test(id) && name && overlap(expected,terms(name)) >= 2 && /\b(?:located|lies|coast|country|region|location|heritage|area|criterion|criteria|inscribed)\b/i.test(claim)) {
      candidates.push({url:`https://whc.unesco.org/en/list/${id}/`,title:name+' — World Heritage List',publisher:'UNESCO',score:70});
    }
  }
  // Institutional external links are discovery metadata, just like citations. They
  // can recover a reference page that is linked outside inline footnotes.
  const section = wikitext.match(/==\s*External links\s*==([\s\S]*?)(?=\n==[^=]|$)/i)?.[1] ?? '';
  for (const match of section.matchAll(/\[(https?:\/\/[^\s\]]+)\s+([^\]]+)\]/gi)) {
    try {
      const url = new URL(match[1]);
      if (!/\.(?:gov|gov\.[a-z]{2}|edu|ac\.[a-z]{2}|int)$/.test(url.hostname) || url.username || url.password || url.port || url.pathname === '/' || /\.(?:pdf|jpg|png|zip|xlsx|mp4)$/i.test(url.pathname)) continue;
      const title = match[2].replace(/[\[\]{}']/g, '').slice(0,500);
      const matchingTerms = overlap(expected,terms(title+' '+decodeURIComponent(url.pathname)));
      if (matchingTerms < 2) continue;
      url.protocol='https:';url.hash='';
      candidates.push({url:url.href,title,publisher:url.hostname,score:matchingTerms*4+20});
    } catch { /* Malformed public discovery URL. */ }
  }
  return candidates.sort((a,b)=>b.score-a.score);
}
// Preserve an initial entity phrase instead of querying a generic fact descriptor.
// This is only used for one additional bounded public search, with no expected answer supplied.
// A named mission, product or other identifier is more specific than a broad topic.
export function namedIdentifier(text: string): string | undefined {
  return text.replace(/[‐‑‒–—−]/g, "-").match(/\b[A-Za-z][A-Za-z0-9]{2,}-\d+[A-Za-z]?\b/)?.[0];
}
// The actor or object before a dated event predicate is the primary search subject.
// A vehicle, venue or person mentioned afterward should not displace it.
export function datedEventSubject(claim: string): { subject: string; event: string; year: string } | undefined {
  const year = claim.match(/\b(?:18|19|20)\d{2}\b/)?.[0];
  const attribution = /^(?:On|In)\s/i.test(claim) ? claim.match(/(\p{Lu}[\p{L}-]+\s+\p{Lu}[\p{L}-]+)\s+(announced|said|declared|stated)\b/u) : null;
  if (year && attribution) return { subject: attribution[1], event: attribution[2], year };
  const event = claim.match(/\b(launched|landed|opened|fell|occurred|took place|were held|was held|announced|signed|won)\b/i);
  if (!year || !event || event.index === undefined) return undefined;
  const prefix = claim.slice(0, event.index).trim().replace(/^(?:The|A|An)\s+/i, "").replace(/^[A-Z][A-Za-z]+[’']s\s+/, "");
  const wholeSubject = prefix.match(/^([A-Z][A-Za-z0-9-]+(?:\s+(?:(?:of|the)\s+)?[A-Z][A-Za-z0-9-]+){1,5})$/)?.[1];
  // Date-fronted, attributed statements may include an occupational description.
  const speaker = /^(?:On|In)\s/i.test(claim) && /^(?:announced|said|declared)$/i.test(event[1])
    ? prefix.match(/(\p{Lu}[\p{L}-]+\s+\p{Lu}[\p{L}-]+)$/u)?.[1]
    : undefined;
  const subject = wholeSubject ?? speaker;
  if (!subject) return undefined;
  return { subject, event: event[1], year };
}
export function numberedSubject(claim: string): string | undefined {
  return claim.match(/^\s*(?:The\s+)?([A-Z][a-zA-Z-]+\s+\d{1,3})\b/)?.[1];
}
export function subjectQuery(query: string, claim: string): string {
  const identifier = numberedSubject(claim) ?? namedIdentifier(claim);
  if (identifier) return identifier;
  const words=query.trim().split(/\s+/).filter(word => word && !/^(?:first|second|third|largest|smallest|modern|former|latest|most|new|the|a|an)$/i.test(word)).slice(0,3);
  if (!words.length) return '';
  const capitalized = claim.match(/\p{Lu}[\p{L}-]+(?:\s+(?:of\s+|the\s+)?\p{Lu}[\p{L}-]+){1,3}/gu) ?? [];
  const named = capitalized.map(phrase=>phrase.replace(/^The\s+/, "")).find(phrase => phrase.split(/\s+/)[0].toLowerCase() === words[0].toLowerCase());
  if (named) return named.slice(0, 120);
  let result=words[0];
  for (const word of words.slice(1)) {
    const phrase=`${result} ${word}`;
    const descriptiveNoun = result === words[0] && /^(?:human|marine|oceanic|atmospheric|planetary|terrestrial|axial|orbital|mammalian|chemical|electrical|mechanical|thermal|blue|red|white|black|green|brown|grey|gray)$/i.test(result);
    if (!claim.toLowerCase().includes(phrase.toLowerCase()) || (!descriptiveNoun && !/^[A-Z0-9]/.test(word))) break;
    result=phrase;
  }
  return result.slice(0,120);
}
function searchPages(body:any): any[] {
  const pages=body.query?.pages;
  if (pages===undefined && !body.query) return [];
  if (!Array.isArray(pages)) throw new VerificationProviderError('INVALID_RESPONSE','Invalid public encyclopedia search.');
  return pages.filter((page:any)=>typeof page.title==='string' && page.title.length<=240 && !page.missing).sort((a:any,b:any)=>(a.index??99)-(b.index??99));
}
export class WikipediaSearchProvider implements SearchProvider {
  async search(query: string, options: { signal?: AbortSignal; limit?: number; claimText?: string; excludePublisher?: string } = {}): Promise<SearchResult[]> {
    const limit = Math.min(6, Math.max(1, options.limit ?? 3));
    const body = await wikipediaJson({action:'query', generator:'search', gsrsearch:query.slice(0,240), gsrlimit:'2', gsrnamespace:'0', prop:'revisions', rvprop:'content', rvslots:'main'}, options.signal);
    const sorted = searchPages(body);
    const wiki: SearchResult[] = sorted.map((page: any)=>({url:`https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replaceAll(' ','_'))}`,title:page.title,publisher:'Wikipedia'}));
    const references = sorted.flatMap((page: any) => rankCitationCandidates(page.revisions?.[0]?.slots?.main?.content ?? '',options.claimText ?? query)) as Array<SearchResult & {score:number}>;
    // Search the agency only when the retrieved pages actually reference it.
    const referencesNASA = references.some(reference => publisherDomain(new URL(reference.url).hostname) === "nasa.gov" && overlap(terms(options.claimText ?? query), terms(reference.title ?? "")) >= 2);
    references.sort((a,b)=>b.score-a.score);
    const domains = new Set<string>();
    const selected = references.filter(reference=>{const domain=publisherDomain(new URL(reference.url).hostname);if(domain===options.excludePublisher||domains.has(domain))return false;domains.add(domain);return true;});
    return [...selected.slice(0,2), ...wiki, ...selected.slice(2)].slice(0,limit).map(result=>referencesNASA ? { ...result, authorityHint: 'nasa' } : result);
  }
  async searchSubject(query:string, options:{signal?:AbortSignal;claimText?:string;excludePublisher?:string}={}):Promise<SearchResult[]> {
    const claim = options.claimText ?? query;
    const dated = options.excludePublisher ? datedEventSubject(claim) : undefined;
    const capitalCountryName = capitalCountry(claim)?.name;
    const primary = capitalCountryName ?? dated?.subject ?? subjectQuery(query, claim);
    // For URL verification, seek references attached to another specific entity or event in the claim.
    const entities = (claim.match(/\b[A-Z][a-zA-Z-]+(?:\s+(?:of\s+|the\s+)?[A-Z][a-zA-Z-]+){1,3}\b|\b[A-Z][a-zA-Z-]+\s+\d{1,3}\b/g) ?? []).map(value=>value.replace(/^The /, ""));
    const alternative = options.excludePublisher && !dated ? entities.find(value=>/\d/.test(value) && !primary.toLowerCase().includes(value.toLowerCase())) ?? entities.find(value=>!primary.toLowerCase().includes(value.toLowerCase()) && !value.toLowerCase().includes(primary.toLowerCase())) : undefined;
    const subject = alternative ?? primary;
    if(!subject)return [];
    const year = alternative ? claim.match(/\b(?:18|19|20)\d{2}\b/)?.[0] : undefined;
    const body=await wikipediaJson({action:'query',generator:'search',gsrsearch:dated ? `${dated.subject} ${dated.event} ${dated.year}` : alternative ? `${subject} ${primary} ${year ?? ''}`.trim() : /\bplanet$/i.test(query) && query.toLowerCase().startsWith(subject.toLowerCase()) ? query : subject,gsrlimit:'1',gsrnamespace:'0',prop:'revisions',rvprop:'content',rvslots:'main'},options.signal);
    const page=searchPages(body)[0];
    if(!page || !page.title.replace(/[‐‑‒–—−]/g,"-").toLowerCase().includes((alternative ? subject.split(/\s+/)[0] : subject).toLowerCase()))return [];
    const references=rankCitationCandidates(page.revisions?.[0]?.slots?.main?.content??'',options.claimText??query).filter(reference=>publisherDomain(new URL(reference.url).hostname)!==options.excludePublisher && (!alternative || overlap(terms(claim),terms(reference.title ?? '')) >= 2));
    return [{url:`https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replaceAll(' ','_'))}`,title:page.title,publisher:'Wikipedia'},...references.slice(0,3)];
  }
  async searchAuthority(query: string, options: { signal?: AbortSignal; claimText?: string; excludePublisher?: string } = {}): Promise<SearchResult[]> {
    if (options.excludePublisher === 'nasa.gov') return this.searchEuropeanSpaceAgency(query, options);

    const year = options.claimText?.match(/\b(?:19|20)\d{2}\b/)?.[0];
    const topic = query.replace(/\b\d{1,2}\s+(?=January|February|March|April|May|June|July|August|September|October|November|December)/gi,' ').replace(/\b(?:January|February|March|April|May|June|July|August|September|October|November|December)(?:\s+\d{1,2}\b)?/gi,' ').replace(/\b(?:19|20)\d{2}\b/g,' ').replace(/\s+/g,' ').trim();
    const url = new URL('https://www.nasa.gov/wp-json/wp/v2/search');
    // Undated claims need their qualifiers (such as viewing conditions or negation).
    // For dated events, the topic and year avoid over-constraining the website search.
    const mission = numberedSubject(options.claimText ?? query);
    const agencyQuery = year && mission ? mission : year ? `${topic} ${year}` : options.claimText || topic;
    url.searchParams.set('search',agencyQuery.slice(0,240));
    url.searchParams.set('per_page','4');
    const response = await fetch(url,{redirect:'error',headers:{accept:'application/json','user-agent':'TrustShield/1.1 (https://github.com/codeankdav/Fakeguard)'},signal:options.signal ? AbortSignal.any([options.signal,AbortSignal.timeout(5000)]) : AbortSignal.timeout(5000)});
    if(!response.ok || !response.body) throw new VerificationProviderError('PROVIDER_FAILURE','Public agency search unavailable.');
    const reader=response.body.getReader(); const chunks:Uint8Array[]=[]; let size=0;
    try { while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>128000){await reader.cancel();throw new VerificationProviderError('INVALID_RESPONSE','Public agency search too large.');}chunks.push(part.value);} } finally{reader.releaseLock();}
    const data=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if(!Array.isArray(data))throw new VerificationProviderError('INVALID_RESPONSE','Invalid public agency search.');
    const keywords=terms(query);
    return data.slice(0,4).flatMap((item:any,index:number)=>{
      try { const source=new URL(item.url);if(source.protocol!=='https:' || source.hostname!=='www.nasa.gov' || source.port || source.username || source.password || source.pathname==='/' || typeof item.title!=='string')return [];
        const title=item.title.slice(0,500); const planning=/\b(celebrate|invites?|readiness|rolls?|target|planned|scheduled|delay|upcoming|update)\b/i.test(title);
        return [{url:source.href,title,publisher:'NASA',score:overlap(keywords,terms(title))*2-index-(planning?12:0)+(mission && title.toLowerCase().trim() === mission.toLowerCase() ? 20 : 0)}];
      }catch{return [];}
    }).sort((a:any,b:any)=>b.score-a.score).slice(0,2);
  }
  private async searchEuropeanSpaceAgency(query: string, options: { signal?: AbortSignal; claimText?: string }): Promise<SearchResult[]> {
    const claim = options.claimText ?? query;
    const dated = datedEventSubject(claim);
    const subject = dated?.subject ?? subjectQuery(query, claim);
    // Agency search is broad: retain the distinctive mission name and event term.
    const names = subject.split(/\s+/).filter(word => !/^(?:space|telescope|observatory|satellite|mission|spacecraft|probe|rocket)$/i.test(word));
    const vehicle = claim.match(/\b(?:on|aboard|using)\s+(?:an?\s+)?([A-Z][A-Za-z]+(?:[- ]\d+[A-Za-z]?)?)\s+rocket\b/)?.[1];
    const event = dated?.event === 'launched' ? 'liftoff' : dated?.event ?? claim.match(/\b(?:lunar landing|landing|launch|liftoff)\b/i)?.[0] ?? '';
    const missionIdentifier = numberedSubject(claim);
    const url = new URL('https://www.esa.int/api/search');
    url.searchParams.set('q', [missionIdentifier ?? names.at(-1) ?? subject, event, vehicle].filter(Boolean).join(' ').slice(0, 120));
    url.searchParams.set('category', 'news');
    const response = await fetch(url, { redirect: 'error', headers: { accept: 'application/json', 'user-agent': 'TrustShield/1.1 (+https://github.com/codeankdav/Fakeguard)' }, signal: options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(5000)]) : AbortSignal.timeout(5000) });
    if (!response.ok || !response.body) throw new VerificationProviderError(response.status === 429 ? 'QUOTA_EXHAUSTED' : 'PROVIDER_FAILURE', 'Public agency search unavailable.');
    const reader = response.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
    try { while (true) { const part = await reader.read(); if (part.done) break; size += part.value.byteLength; if (size > 128000) { await reader.cancel(); throw new VerificationProviderError('INVALID_RESPONSE', 'Public agency search too large.'); } chunks.push(part.value); } } finally { reader.releaseLock(); }
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const results = body?.hits?.articles?.results;
    if (!Array.isArray(results)) return [];
    const keywords = terms(claim);
    return results.slice(0, 8).flatMap((item: any, index: number) => {
      try {
        if (typeof item.title !== 'string' || !Array.isArray(item.cta)) return [];
        const link = item.cta.find((entry: any) => typeof entry?.url === 'string')?.url;
        if (!link) return [];
        const source = new URL(link, 'https://www.esa.int');
        if (source.protocol !== 'https:' || source.hostname !== 'www.esa.int' || source.username || source.password || source.port || !source.pathname.startsWith('/articles/')) return [];
        const title = item.title.slice(0, 500);
        if (overlap(keywords, terms(title)) < 2) return [];
        const date = typeof item.date === 'string' ? Date.parse(item.date) : NaN;
        const planning = /\b(?:planned|target|watch|upcoming|scheduled|confirmed|delay|readiness)\b/i.test(title);
        const score = overlap(keywords, terms(title)) * 4 - index - (planning ? 12 : 0) + (dated && Number.isFinite(date) && new Date(date).getUTCFullYear() === Number(dated.year) ? 8 : 0);
        return [{ url: source.href, title, publisher:'European Space Agency', ...(Number.isFinite(date) ? {publishedAt: new Date(date).toISOString()} : {}), score }];
      } catch { return []; }
    }).sort((a: any,b: any)=>b.score-a.score).slice(0, 1);
  }

}
export function wikipediaTitle(url:string):string|null{
 try{const parsed=new URL(url);if(parsed.protocol!=='https:'||parsed.hostname!=='en.wikipedia.org'||parsed.port||parsed.username||parsed.password||!parsed.pathname.startsWith('/wiki/'))return null;const title=decodeURIComponent(parsed.pathname.slice(6)).replaceAll('_',' ');return title&&title.length<=240&&!title.includes(':')?title:null;}catch{return null;}
}
export async function fetchWikipediaText(url:string,signal?:AbortSignal):Promise<{url:string;contentType:string;body:string}>{
 const title=wikipediaTitle(url);if(!title)throw Error('Invalid encyclopedia title.');
 const body=await wikipediaJson({action:'query',prop:'extracts',titles:title,explaintext:'1',redirects:'1'},signal);
 const pages=body.query?.pages;
 if(!Array.isArray(pages)||pages.length!==1||typeof pages[0].extract!=='string'||typeof pages[0].title!=='string'||pages[0].missing)throw Error('Encyclopedia passage unavailable.');
 const sourceUrl=`https://en.wikipedia.org/wiki/${encodeURIComponent(pages[0].title.replaceAll(' ','_'))}`;
 if(!wikipediaTitle(sourceUrl))throw Error('Invalid encyclopedia source.');
 // Bibliographies and related-link lists are not article evidence. Retain the actual
 // contiguous article body, including later substantive sections.
 const extract=pages[0].extract as string;
 const backMatter=extract.search(/\n==\s*(?:See also|References|Bibliography|Further reading|External links|Notes and references)\s*==\s*\n/i);
 return {url:sourceUrl,contentType:'text/plain',body:extract.slice(0,backMatter>0?Math.min(backMatter,200000):200000)};
}
