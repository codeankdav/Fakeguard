import { load } from 'cheerio';
import { safeFetchText } from '../../lib/safe-fetch.ts';
import type { SearchResult } from './types.ts';

export type PublicAuthority = 'medical' | 'ocean' | 'berlin-history';

export function publicAuthorityFor(claim: string): PublicAuthority | undefined {
  if (/\b(?:anatomy|human heart|atria|ventricles|organs?|blood vessels|arteries|neurotransmitters|medical|disease|diagnosis|vaccines?)\b/i.test(claim)) return 'medical';
  if (/\b(?:seawater|ocean|marine|underwater|salinity)\b/i.test(claim) && /\b(?:sound|acoustic|temperature|pressure|waves|currents|salinity)\b/i.test(claim)) return 'ocean';
  if (/\bBerlin\b/i.test(claim) && /\b(?:18|19|20)\d{2}\b/.test(claim)) return 'berlin-history';
  return undefined;
}

function words(value: string): Set<string> {
  return new Set(value.toLowerCase().match(/[\p{L}\d]{3,}/gu)?.filter(x => !['the','and','with','from','that','about','through','would','have','into'].includes(x)).map(x => x === "fell" ? "fall" : x.slice(0, 5)) ?? []);
}
function relevance(title: string, query: string): number {
  const terms = words(query); return [...words(title)].filter(word => terms.has(word)).length;
}
function publicUrl(raw: string | undefined, base: string, host?: string): string | undefined {
  if (!raw) return undefined;
  try {
    const url = new URL(raw, base);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.pathname === '/' || (host && url.hostname !== host) || /\.(?:pdf|zip|jpg|png|mp4)$/i.test(url.pathname)) return undefined;
    url.hash = ''; return url.href;
  } catch { return undefined; }
}

export function medicalCandidates(xml: string, query: string): SearchResult[] {
  const $ = load(xml, { xml: true });
  const results = $('list document site').toArray().flatMap(node => {
    const title = $(node).attr('title') ?? '';
    const url = publicUrl($(node).attr('url'), 'https://medlineplus.gov');
    const score = relevance(title, query);
    if (!url || !title || score === 0) return [];
    return [{ url, title: title.slice(0, 500), publisher: $(node).find('organization').text().trim().slice(0, 120) || new URL(url).hostname, score }];
  });
  return results.sort((a,b) => b.score-a.score).filter((r,i,list) => list.findIndex(x => x.url === r.url) === i).slice(0, 3);
}

export function agencyLinks(html: string, query: string, base: string, host: string): SearchResult[] {
  const $ = load(html);
  const results = $('a[href]').toArray().flatMap(node => {
    const title = $(node).text().replace(/\s+/g,' ').trim();
    const url = publicUrl($(node).attr('href'), base, host);
    if (!url || !title || title.startsWith('http') || title.length > 250 || url === base) return [];
    const score = relevance(title, query);
    if (score < 2 || (host === "www.berlin.de" && !new URL(url).pathname.startsWith("/en/history/"))) return [];
    // Explanatory reference pages take precedence over podcasts and promotional news.
    const formatBonus = /\/insight\/|\b(?:understanding|explained|how|what|facts|opening|fall)\b/i.test(title+' '+url) ? 3 : 0;
    return [{ url, title, publisher: host, score: score + formatBonus }];
  });
  return results.sort((a,b) => b.score-a.score).filter((r,i,list) => list.findIndex(x => x.url === r.url) === i).slice(0, 3);
}

async function getPublic(url: string, signal?: AbortSignal, xml = false): Promise<string> {
  const result = await safeFetchText(url, { signal, timeoutMs: 5000, maxBytes: 1024*1024, maxRedirects: 0, allowedContentTypes: xml ? ['text/xml','application/xml'] : ['text/html'], userAgent: 'TrustShield/1.1 (+https://github.com/codeankdav/Fakeguard)' });
  return result.body;
}

export async function searchPublicAuthority(kind: PublicAuthority, query: string, claim: string, signal?: AbortSignal): Promise<SearchResult[]> {
  if (kind === 'medical') {
    const url = new URL('https://wsearch.nlm.nih.gov/ws/query');
    const keywords = query.trim();
    const term = /\b(?:anatomy|chambers|atria|ventricles|organs?)\b/i.test(claim) ? `${keywords} anatomy` : query;
    url.search = new URLSearchParams({ db:'healthTopics', term:term.slice(0,150), retmax:'5', rettype:'topic', tool:'TrustShield' }).toString();
    return medicalCandidates(await getPublic(url.href,signal,true), `${claim} anatomy`);
  }
  if (kind === 'ocean') {
    const url = new URL('https://www.fisheries.noaa.gov/search');
    const subject = query.toLowerCase().match(/\b(?:sound|acoustics|temperature|pressure|waves|currents|salinity)\b/)?.[0];
    url.searchParams.set('oq', subject ? `${subject} ocean` : query.slice(0,120));
    return agencyLinks(await getPublic(url.href,signal), `${claim} ocean`, url.href, url.hostname);
  }
  const index = 'https://www.berlin.de/en/history/';
  const first = agencyLinks(await getPublic(index,signal), claim, index, 'www.berlin.de')[0];
  if (!first) return [];
  const related = agencyLinks(await getPublic(first.url,signal), claim, first.url, 'www.berlin.de');
  return [...related, first];
}
