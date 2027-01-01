import test from 'node:test';
import assert from 'node:assert/strict';
import {WikipediaSearchProvider,fetchWikipediaText,wikipediaTitle,rankCitationCandidates,subjectQuery,datedEventSubject} from './wikipedia.ts';
import {selectRelevantPassage,verifyClaims} from './verification.service.ts';
import {createVerificationProviders} from './providers.ts';
test('encyclopedia uses fixed endpoint and bounded results; passages come from fetched page',async()=>{
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async(input,init)=>{
  const url=new URL(String(input));assert.equal(url.origin,'https://en.wikipedia.org');assert.equal(url.pathname,'/w/api.php');assert.equal(init?.redirect,'error');calls++;
  return new Response(JSON.stringify(url.searchParams.has('gsrsearch')?{query:{pages:[{title:'Ocean exploration',index:1,revisions:[{slots:{main:{content:'Ocean exploration results. <ref>{{cite web |url=https://example.gov/ocean-exploration |title=Ocean exploration results}}</ref><ref>{{cite web |url=https://example.gov/unrelated |title=Unrelated}}</ref>'}}}]}]}}:{query:{pages:[{title:'Ocean exploration',extract:'Actual public encyclopedia passage.'}]}}));
 };
 try{const results=await new WikipediaSearchProvider().search('Ocean exploration');assert.equal(results[0].url,'https://example.gov/ocean-exploration');assert.equal(results[1].url,'https://en.wikipedia.org/wiki/Ocean_exploration');assert.equal(results.length,2);const page=await fetchWikipediaText(results[1].url);assert.equal(page.body,'Actual public encyclopedia passage.');assert.equal(calls,2);}finally{globalThis.fetch=original;}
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


test('contextual citation ranking prefers relevant completed events and drops dead links',()=>{
 const text='A probe landed at the observatory on 12 March 2010. <ref>{{cite web |url=https://agency.gov/landing |title=Probe lands at observatory on 12 March 2010}}</ref><ref>{{cite web |url=https://agency.gov/plan |title=Planned probe observatory landing}}</ref><ref>{{cite web |url=https://example.org/dead |title=Probe lands at observatory |url-status=dead}}</ref>';
 const results=rankCitationCandidates(text,'Probe landed at the observatory on 12 March 2010.');
 assert.equal(results[0].url,'https://agency.gov/landing');
 assert.ok(!results.some(item=>item.url.endsWith('/dead')));
});

test('public agency lookup uses fixed HTTPS endpoint and rejects non-agency results',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async(input,init)=>{
  const url=new URL(String(input));assert.equal(url.origin,'https://www.nasa.gov');assert.equal(url.pathname,'/wp-json/wp/v2/search');assert.equal(init?.redirect,'error');assert.equal(url.searchParams.get('search'),'probe landing 2010');
  return new Response(JSON.stringify([{title:'Probe landing',url:'https://www.nasa.gov/mission/report/'},{title:'External',url:'https://nasa.gov.evil.test/report'}]));
 };
 try{const results=await new WikipediaSearchProvider().searchAuthority('probe landing',{claimText:'Probe landed in 2010'});assert.deepEqual(results.map(r=>r.url),['https://www.nasa.gov/mission/report/']);}finally{globalThis.fetch=original;}
});

test('agency search is charged to the shared cap and reserves direct plus distinct evidence',async()=>{
 const old=process.env.TRUSTSHIELD_VERIFICATION_ENABLED;process.env.TRUSTSHIELD_VERIFICATION_ENABLED='true';const kinds:string[]=[];let authorityCalls=0;
 try{const result=await verifyClaims([{id:'c',text:'Public moon claim',type:'factual'}],{search:{search:async()=>[{url:'https://en.wikipedia.org/wiki/Public_claim',authorityHint:'nasa'},{url:'https://example.org/review'}],searchAuthority:async()=>{authorityCalls++;return [{url:'https://www.nasa.gov/report'}];}},factCheck:{search:async()=>[]}},{maxSearches:3,maxEvidenceFetches:3,globalBudget:{reserve:async kind=>{kinds.push(kind);return true;}},fetchText:async url=>({url,contentType:'text/plain',body:'Real fixture passage for public claim.'})});assert.equal(authorityCalls,1);assert.deepEqual(kinds,['search','fact_check','search','evidence','evidence','evidence']);assert.equal(result.evidence.length,3);assert.ok(result.evidence.some(e=>e.independentSourceKey==='nasa.gov'));}finally{if(old===undefined)delete process.env.TRUSTSHIELD_VERIFICATION_ENABLED;else process.env.TRUSTSHIELD_VERIFICATION_ENABLED=old;}
});


test('undated agency lookup retains the qualifiers of the sanitized claim',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async(input)=>{const url=new URL(String(input));assert.equal(url.searchParams.get('search'),'The observation is visible without magnification.');return new Response('[]');};
 try{await new WikipediaSearchProvider().searchAuthority('observation visible',{claimText:'The observation is visible without magnification.'});}finally{globalThis.fetch=original;}
});

test('multi-claim reports allocate search and evidence to each claim within the same cap',async()=>{
 const old=process.env.TRUSTSHIELD_VERIFICATION_ENABLED;process.env.TRUSTSHIELD_VERIFICATION_ENABLED='true';const kinds:string[]=[];const queries:string[]=[];
 try{const result=await verifyClaims([{id:'a',text:'First public claim',type:'factual'},{id:'b',text:'Second public claim',type:'factual'}],{search:{search:async query=>{queries.push(query);return [1,2,3].map(i=>({url:`https://example${i}.org/${encodeURIComponent(query)}`}));}},factCheck:{search:async()=>[]}},{maxSearches:3,maxEvidenceFetches:3,globalBudget:{reserve:async kind=>{kinds.push(kind);return true;}},fetchText:async url=>({url,contentType:'text/plain',body:'Public evidence fixture.'})});assert.deepEqual(queries,['First public claim','Second public claim']);assert.deepEqual(kinds,['search','fact_check','search','evidence','evidence','evidence']);assert.ok(result.evidence.some(e=>e.claimId==='a'));assert.ok(result.evidence.some(e=>e.claimId==='b'));}finally{if(old===undefined)delete process.env.TRUSTSHIELD_VERIFICATION_ENABLED;else process.env.TRUSTSHIELD_VERIFICATION_ENABLED=old;}
});

test('subject search discovers a prose entity page within a single public API call',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async(input,init)=>{const url=new URL(String(input));assert.equal(url.origin,'https://en.wikipedia.org');assert.equal(url.searchParams.get('gsrsearch'),'quartz');assert.equal(url.searchParams.get('gsrlimit'),'1');assert.equal(init?.redirect,'error');return new Response(JSON.stringify({query:{pages:[{title:'Quartz',revisions:[{slots:{main:{content:'Quartz is a mineral.'}}}]}]}}));};
 try{const result=await new WikipediaSearchProvider().searchSubject('quartz mineral hardness',{claimText:'Quartz has a particular mineral hardness.'});assert.equal(result[0].url,'https://en.wikipedia.org/wiki/Quartz');}finally{globalThis.fetch=original;}
});

test('non-agency broad results use one reserved subject search and retain distinct external evidence',async()=>{
 const old=process.env.TRUSTSHIELD_VERIFICATION_ENABLED;process.env.TRUSTSHIELD_VERIFICATION_ENABLED='true';const kinds:string[]=[];
 try{const result=await verifyClaims([{id:'c',text:'A mineral has a particular property',searchQuery:'mineral property',type:'factual'}],{search:{search:async()=>[{url:'https://en.wikipedia.org/wiki/List_of_properties',title:'List of properties'},{url:'https://agency.example/property'}],searchSubject:async()=>[{url:'https://en.wikipedia.org/wiki/Mineral',title:'Mineral'},{url:'https://university.example/mineral'}]},factCheck:{search:async()=>[]}},{maxSearches:3,maxEvidenceFetches:3,globalBudget:{reserve:async kind=>{kinds.push(kind);return true;}},fetchText:async url=>({url,contentType:'text/plain',body:'Public evidence fixture.'})});assert.deepEqual(kinds,['search','fact_check','search','evidence','evidence','evidence']);assert.ok(result.evidence.some(e=>e.sourceUrl.endsWith('/Mineral')));assert.ok(result.evidence.some(e=>e.sourceUrl.includes('university.example')));assert.ok(!result.evidence.some(e=>e.sourceUrl.endsWith('List_of_properties')));}finally{if(old===undefined)delete process.env.TRUSTSHIELD_VERIFICATION_ENABLED;else process.env.TRUSTSHIELD_VERIFICATION_ENABLED=old;}
});


test('encyclopedia passages exclude back matter while retaining later substantive sections',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async()=>new Response(JSON.stringify({query:{pages:[{title:'Example',extract:'Opening definition.\n== Substantive section ==\nDirect evidence.\n== References ==\nUnrelated reference title.'}]}}));
 try{const result=await fetchWikipediaText('https://en.wikipedia.org/wiki/Example');assert.match(result.body,/Direct evidence/);assert.doesNotMatch(result.body,/Unrelated reference/);}finally{globalThis.fetch=original;}
});

test("subject fallback skips leading generic ordinal and descriptive words", () => {
  assert.equal(subjectQuery("first modern Olympic Games 1896", "The first modern Olympic Games took place in 1896."), "Olympic Games");
});

test('unrelated agency links do not trigger an agency search',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async()=>new Response(JSON.stringify({query:{pages:[{title:'Quartz',revisions:[{slots:{main:{content:'Quartz mineral hardness. <ref>{{cite web |url=https://example.org/quartz |title=Quartz mineral hardness}}</ref>\nOther topic. <ref>{{cite web |url=https://www.nasa.gov/unrelated |title=Space observations}}</ref>'}}}]}]}}));
 try{const result=await new WikipediaSearchProvider().search('quartz mineral hardness',{claimText:'Quartz mineral hardness is measured on a scale.'});assert.ok(!result.some(r=>r.authorityHint==='nasa'));}finally{globalThis.fetch=original;}
});

test('a numbered named subject and ordinal outrank broad country references', () => {
 const claim='A nation became the fourth country to land the Aurora‑7 mission.';
 assert.equal(subjectQuery('nation fourth country landing',claim),'Aurora-7');
 const wikitext='A nation landed the Aurora-7 mission. <ref>{{cite web |url=https://news.example/general |title=Nation celebrates Aurora-7 landing mission}}</ref> The Aurora-7 was the fourth landing. <ref>{{cite web |url=https://science.example/rank |title=Aurora-7 becomes 4th country to land}}</ref>';
 assert.equal(rankCitationCandidates(wikitext,claim)[0].url,'https://science.example/rank');
 const text='Aurora-7 was the fourth country to land. '+('General national health and mission news from the country. '.repeat(150));
 assert.match(selectRelevantPassage(text,claim),/fourth country/);
});

test('a complete proper-noun subject prevents a generic adjacent topic from satisfying discovery',()=>{
 assert.equal(subjectQuery('Pacific Atlantic Ocean surface area','The Pacific Ocean covers a smaller total surface area than the Atlantic Ocean.'),'Pacific Ocean');
});


test('dated event discovery prefers contemporary reporting to an earlier plan', () => {
 const claim='The research probe launched on 12 March 2010.';
 const refs='The research probe launched on 12 March 2010. <ref>{{cite web |url=https://news.example/plan |title=Research probe launch |date=10 March 2010}}</ref><ref>{{cite web |url=https://science.example/report |title=Research probe launch |date=12 March 2010}}</ref>';
 assert.equal(rankCitationCandidates(refs,claim)[0].url,'https://science.example/report');
});


test('dated article discovery anchors the main actor rather than the vehicle', async () => {
 const claim='The North Star Observatory launched on 12 March 2010 on an Aurora-7 rocket.';
 assert.deepEqual(datedEventSubject(claim), {subject:'North Star Observatory',event:'launched',year:'2010'});
 const original=globalThis.fetch;
 globalThis.fetch=async (input)=>{const url=new URL(String(input));assert.equal(url.searchParams.get('gsrsearch'),'North Star Observatory launched 2010');return new Response(JSON.stringify({query:{pages:[{title:'North Star Observatory',revisions:[{slots:{main:{content:'Observatory launch.'}}}]}]}}));};
 try {const result=await new WikipediaSearchProvider().searchSubject('Aurora-7 rocket', {claimText:claim,excludePublisher:'example.org'});assert.equal(result[0].url,'https://en.wikipedia.org/wiki/North_Star_Observatory');} finally {globalThis.fetch=original;}
});

test('passage selection scores the full returned window and retains reported timing',()=>{
 const source='Background. '.repeat(200)+'The minister announced a new travel rule.'+' Earlier drafts planned implementation the next day. '.repeat(12)+' At the press conference the minister said the new rule would take effect immediately.'+' Related news. '.repeat(200);
 const passage=selectRelevantPassage(source,'The minister announced the new travel rule would take effect immediately.');
 assert.ok(source.includes(passage));assert.match(passage,/announced/);assert.match(passage,/immediately/);assert.ok(passage.length<=2000);
});

test('NASA-submitted launch uses one bounded independent ESA search and rejects off-host links',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async(input,init)=>{const url=new URL(String(input));assert.equal(url.origin,'https://www.esa.int');assert.equal(url.pathname,'/api/search');assert.equal(url.searchParams.get('q'),'Star liftoff Aurora-7');assert.equal(init?.redirect,'error');return new Response(JSON.stringify({hits:{articles:{results:[{title:'North Star liftoff on Aurora-7',date:'12 Mar. 2010',cta:[{url:'/articles/north-star-liftoff'}]},{title:'North Star liftoff on Aurora-7',cta:[{url:'https://evil.example/articles/fake'}]}]}}}));};
 try{const results=await new WikipediaSearchProvider().searchAuthority('North Star Observatory launched 2010',{claimText:'The North Star Observatory launched on 12 March 2010 on an Aurora-7 rocket.',excludePublisher:'nasa.gov'});assert.equal(results.length,1);assert.equal(results[0].url,'https://www.esa.int/articles/north-star-liftoff');}finally{globalThis.fetch=original;}
});

test('common descriptive modifiers retain the actual noun in subject fallback',()=>{
 assert.equal(subjectQuery('human heart chambers','A typical adult human heart has chambers.'),'human heart');
 assert.equal(subjectQuery('marine mammal habitat','A marine mammal lives in the ocean.'),'marine mammal');
});

test('date-fronted attributed claims retain the named speaker rather than a date or job title',()=>{
 assert.deepEqual(datedEventSubject('On 4 May 2001, government spokesperson Émile Laurent announced that the new rules would take effect immediately.'),{subject:'Émile Laurent',event:'announced',year:'2001'});
 assert.equal(subjectQuery('blue whale largest fish','The blue whale is the largest living animal.'),'blue whale');
});

test('institutional external links are bounded discovery candidates, not unrelated or archival links',()=>{
 const refs='== External links ==\n* [https://www.example.gov/species/blue-whale Species reference]\n* [https://www.example.com/blue-whale Advertisement]\n* [https://archive.org/blue-whale Old archive]\n* [https://www.example.edu/chemistry Unrelated lesson]';
 const candidates=rankCitationCandidates(refs,'The blue whale is the largest living animal.');assert.deepEqual(candidates.map(c=>c.url),['https://www.example.gov/species/blue-whale']);
});

test('public heritage metadata discovers the associated official record without deriving a location or verdict',()=>{
 const text='{{Infobox UNESCO World Heritage Site\n| name = Example Coastal Park\n| ID = 123\n| location = Unverified\n}}';
 const result=rankCitationCandidates(text,'Example Coastal Park lies off a particular coast.');assert.equal(result[0]?.url,'https://whc.unesco.org/en/list/123/');assert.equal(result[0]?.publisher,'UNESCO');
 assert.equal(rankCitationCandidates(text,'A different site lies on the coast.').length,0);
});

test('elevation superlatives rank sources about mountain height ahead of weather equipment',()=>{
 const wikitext='A mountain has the highest summit. <ref>{{cite web|url=https://example.org/weather|title=Highest weather station on Example Mountain}}</ref><ref>{{cite web|url=https://example.edu/height|title=Elevation of Example Mountain}}</ref>';
 assert.equal(rankCitationCandidates(wikitext,'Example Mountain has the highest summit above sea level.')[0].url,'https://example.edu/height');
});

test('date-fronted event with a subsequent attributed statement selects the speaker', () => {
  assert.deepEqual(datedEventSubject('On 4 May 2001 the border opened after Émile Laurent announced that new rules would take effect immediately.'), {subject:'Émile Laurent',event:'announced',year:'2001'});
});

test('a planetary reference search preserves the disambiguating planet term', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async input => {
    assert.equal(new URL(String(input)).searchParams.get('gsrsearch'), 'earth planet');
    return new Response(JSON.stringify({query:{pages:[{title:'Earth',revisions:[{slots:{main:{content:'Earth is a planet.'}}}]}]}}));
  };
  try {
    const candidates = await new WikipediaSearchProvider().searchSubject('earth planet', {claimText:'Earth rotates once per day.'});
    assert.equal(candidates[0]?.url, 'https://en.wikipedia.org/wiki/Earth');
  } finally { globalThis.fetch = original; }
});

test('ESA search retains a numbered mission identifier and event phrase', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = new URL(String(input));
    assert.equal(url.searchParams.get('q'), 'Odyssey 7 lunar landing');
    return new Response(JSON.stringify({hits:{articles:{results:[{title:'Odyssey 7 landing site',cta:[{url:'/articles/landing-site'}]}]}}}));
  };
  try { const found = await new WikipediaSearchProvider().searchAuthority('Odyssey 7 lunar landing', {claimText:'Odyssey 7 made its first crewed lunar landing in 1971.',excludePublisher:'nasa.gov'}); assert.equal(found[0]?.url, 'https://www.esa.int/articles/landing-site'); }
  finally { globalThis.fetch = original; }
});

test('numbered mission discovery reserves both agency searches even when encyclopedia returns no results', async () => {
  const old = process.env.TRUSTSHIELD_VERIFICATION_ENABLED;
  process.env.TRUSTSHIELD_VERIFICATION_ENABLED = 'true';
  const provider = new WikipediaSearchProvider();
  const calls: string[] = [];
  const kinds: string[] = [];
  provider.search = async query => { calls.push(query); return []; };
  provider.searchAuthority = async (_query, options) => {
    const host = options?.excludePublisher === 'nasa.gov' ? 'www.esa.int' : 'www.nasa.gov';
    calls.push(host);
    return [{ url: `https://${host}/mission/history`, title: 'Odyssey 7 mission history' }];
  };
  try {
    const result = await verifyClaims([{ id: 'c', text: 'Odyssey 7 made its first crewed lunar landing in 1971.', type: 'factual' }], { search: provider }, {
      maxSearches: 3, maxEvidenceFetches: 3,
      globalBudget: { reserve: async kind => { kinds.push(kind); return true; } },
      fetchText: async url => ({ url, contentType: 'text/plain', body: 'Public mission history fixture.' }),
    });
    assert.deepEqual(calls, ['Odyssey 7', 'www.esa.int', 'www.nasa.gov']);
    assert.deepEqual(kinds, ['search', 'search', 'search', 'evidence', 'evidence']);
    assert.deepEqual(result.evidence.map(record => record.independentSourceKey), ['nasa.gov', 'esa.int']);
  } finally {
    if (old === undefined) delete process.env.TRUSTSHIELD_VERIFICATION_ENABLED;
    else process.env.TRUSTSHIELD_VERIFICATION_ENABLED = old;
  }
});
