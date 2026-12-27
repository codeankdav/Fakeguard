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
// Prefer relevant public-institution links discovered in encyclopedia references.
// These are candidates only; the existing guarded page fetch must retrieve direct evidence.
function institutionalCandidate(raw: unknown, query: string): { url: string; publisher: string; score: number } | null {
  if (typeof raw !== 'string' || raw.length > 2000) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.pathname === '/') return null;
    if (!/\.(gov|gov\.[a-z]{2}|gouv\.[a-z]{2}|edu|ac\.[a-z]{2}|int)$/.test(url.hostname)) return null;
    const keywords = query.toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length >= 4);
    const path = decodeURIComponent(url.pathname).toLowerCase();
    const overlap = keywords.filter(word => path.includes(word)).length;
    if (!overlap) return null;
    const score = overlap * 2 - (/target|planned|schedule|prelaunch|upcoming/.test(path) ? 3 : 0);
    url.hash = ''; url.search = '';
    return { url: url.href, publisher: url.hostname, score };
  } catch { return null; }
}
export class WikipediaSearchProvider implements SearchProvider {
  async search(query: string, options: { signal?: AbortSignal; limit?: number } = {}): Promise<SearchResult[]> {
    const limit = Math.min(3, Math.max(1, options.limit ?? 3));
    const body = await wikipediaJson({action:'query', generator:'search', gsrsearch:query.slice(0,240), gsrlimit:'3', gsrnamespace:'0', prop:'extlinks', ellimit:'100', elprotocol:'https'}, options.signal);
    const pages = body.query?.pages;
    if (pages === undefined && !body.query) return [];
    if (!Array.isArray(pages)) throw new VerificationProviderError('INVALID_RESPONSE','Invalid public encyclopedia search.');
    const sorted = pages.filter((page: any) => typeof page.title === 'string' && page.title.length <= 240).sort((a: any,b: any)=>(a.index ?? 99)-(b.index ?? 99));
    const wiki: SearchResult[] = sorted.map((page: any)=>({url:`https://en.wikipedia.org/wiki/${encodeURIComponent(page.title.replaceAll(' ','_'))}`,title:page.title,publisher:'Wikipedia'}));
    const institutions = sorted.flatMap((page: any) => Array.isArray(page.extlinks) ? page.extlinks.map((link: any)=>institutionalCandidate(link.url,query)).filter(Boolean) : []).sort((a: any,b: any)=>b.score-a.score);
    const unique = [...new Map<string, SearchResult>(institutions.map((item: any) => [item.url, { url: item.url, publisher: item.publisher }])).values()];
    return (wiki.length ? [wiki[0], ...unique.slice(0, 2), ...wiki.slice(1)] : []).slice(0, limit);
  }
}
export function wikipediaTitle(url:string):string|null{
 try{const parsed=new URL(url);if(parsed.protocol!=='https:'||parsed.hostname!=='en.wikipedia.org'||parsed.port||parsed.username||parsed.password||!parsed.pathname.startsWith('/wiki/'))return null;const title=decodeURIComponent(parsed.pathname.slice(6)).replaceAll('_',' ');return title&&title.length<=240&&!title.includes(':')?title:null;}catch{return null;}
}
export async function fetchWikipediaText(url:string,signal?:AbortSignal):Promise<{url:string;contentType:string;body:string}>{
 const title=wikipediaTitle(url);if(!title)throw Error('Invalid encyclopedia title.');
 const body=await wikipediaJson({action:'query',prop:'extracts',titles:title,explaintext:'1',exchars:'30000',redirects:'1'},signal);
 const pages=body.query?.pages;
 if(!Array.isArray(pages)||pages.length!==1||typeof pages[0].extract!=='string'||typeof pages[0].title!=='string'||pages[0].missing)throw Error('Encyclopedia passage unavailable.');
 const sourceUrl=`https://en.wikipedia.org/wiki/${encodeURIComponent(pages[0].title.replaceAll(' ','_'))}`;
 if(!wikipediaTitle(sourceUrl))throw Error('Invalid encyclopedia source.');
 return {url:sourceUrl,contentType:'text/plain',body:pages[0].extract.slice(0,30000)};
}
