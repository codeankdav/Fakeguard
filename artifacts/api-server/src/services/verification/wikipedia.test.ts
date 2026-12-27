import test from 'node:test';
import assert from 'node:assert/strict';
import {WikipediaSearchProvider,fetchWikipediaText,wikipediaTitle} from './wikipedia.ts';
import {selectRelevantPassage,verifyClaims} from './verification.service.ts';
import {createVerificationProviders} from './providers.ts';
test('encyclopedia uses fixed endpoint and bounded results; passages come from fetched page',async()=>{
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async(input,init)=>{
  const url=new URL(String(input));assert.equal(url.origin,'https://en.wikipedia.org');assert.equal(url.pathname,'/w/api.php');assert.equal(init?.redirect,'error');calls++;
  return new Response(JSON.stringify(url.searchParams.has('gsrsearch')?{query:{pages:[{title:'Ocean exploration',index:1,extlinks:[{url:'https://example.gov/ocean-exploration'},{url:'https://example.gov.evil.test/ocean-exploration'},{url:'https://example.gov/unrelated'}]}]}}:{query:{pages:[{title:'Ocean exploration',extract:'Actual public encyclopedia passage.'}]}}));
 };
 try{const results=await new WikipediaSearchProvider().search('Ocean exploration');assert.equal(results[0].url,'https://en.wikipedia.org/wiki/Ocean_exploration');assert.equal(results[1].url,'https://example.gov/ocean-exploration');assert.equal(results.length,2);const page=await fetchWikipediaText(results[0].url);assert.equal(page.body,'Actual public encyclopedia passage.');assert.equal(calls,2);}finally{globalThis.fetch=original;}
});
test('invalid encyclopedia destinations and namespace pages never fetch',async()=>{
 for(const url of ['http://en.wikipedia.org/wiki/Earth','https://en.wikipedia.org.evil.test/wiki/Earth','https://user@en.wikipedia.org/wiki/Earth','https://en.wikipedia.org/wiki/Special:Random','https://127.0.0.1/wiki/Earth']){assert.equal(wikipediaTitle(url),null);await assert.rejects(()=>fetchWikipediaText(url));}
});
test('oversized responses and missing pages fail closed',async()=>{
 const original=globalThis.fetch;
 try{globalThis.fetch=async()=>new Response('x'.repeat(512001));await assert.rejects(()=>new WikipediaSearchProvider().search('topic'));globalThis.fetch=async()=>new Response(JSON.stringify({query:{pages:[{missing:true,title:'Missing'}]}}));await assert.rejects(()=>fetchWikipediaText('https://en.wikipedia.org/wiki/Missing'));}finally{globalThis.fetch=original;}
});
test('relevant excerpt is a bounded contiguous part of the source',()=>{
 const source='Other context. '.repeat(300)+'A probe launched on 12 March 2010. '+'More background. '.repeat(200);const passage=selectRelevantPassage(source,'A probe launched on 12 March 2010');assert.ok(source.includes(passage));assert.ok(passage.includes('12 March 2010'));assert.ok(passage.length<=2000);
});
test('new provider stays off outside the approved preview branch',()=>{
 const previous={...process.env};try{process.env.TRUSTSHIELD_WIKIPEDIA_ENABLED='true';delete process.env.TRUSTSHIELD_BRAVE_ENABLED;process.env.VERCEL_ENV='production';process.env.VERCEL_GIT_COMMIT_REF='main';assert.equal(createVerificationProviders().search,undefined);process.env.VERCEL_ENV='preview';process.env.VERCEL_GIT_COMMIT_REF='feature/v1.1-verification';assert.ok(createVerificationProviders().search instanceof WikipediaSearchProvider);}finally{for(const key of Object.keys(process.env))if(!(key in previous))delete process.env[key];Object.assign(process.env,previous);}
});
test('search cap applies across providers and one provider failure does not discard another result',async()=>{
 const old=process.env.TRUSTSHIELD_VERIFICATION_ENABLED;process.env.TRUSTSHIELD_VERIFICATION_ENABLED='true';let calls=0;
 try{const result=await verifyClaims([1,2,3].map(i=>({id:String(i),text:'Public claim',type:'factual' as const})),{search:{search:async()=>{calls++;return [];}},factCheck:{search:async()=>{calls++;throw Error('offline');}}},{maxSearches:3,globalBudget:{reserve:async()=>true}});assert.equal(calls,3);assert.equal(result.status,'insufficient_evidence');}finally{if(old===undefined)delete process.env.TRUSTSHIELD_VERIFICATION_ENABLED;else process.env.TRUSTSHIELD_VERIFICATION_ENABLED=old;}
});
