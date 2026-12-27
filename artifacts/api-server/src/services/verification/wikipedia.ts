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
export class WikipediaSearchProvider implements SearchProvider {
 async search(query:string,options:{signal?:AbortSignal;limit?:number}={}):Promise<SearchResult[]>{
  const body=await wikipediaJson({action:'query',list:'search',srsearch:query.slice(0,240),srlimit:String(Math.min(3,options.limit??3)),srnamespace:'0'},options.signal);
  if(!Array.isArray(body.query?.search))throw new VerificationProviderError('INVALID_RESPONSE','Invalid public encyclopedia search.');
  return body.query.search.flatMap((item:any)=>typeof item.title==='string'&&item.title.length<=240?[{url:`https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replaceAll(' ','_'))}`,title:item.title,publisher:'Wikipedia'}]:[]);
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
