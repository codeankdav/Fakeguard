import test from 'node:test';
import assert from 'node:assert/strict';
import {extractFactualClaims, adjudicateEvidence} from './verification.service.ts';
test('GPT-OSS extraction limits reasoning without increasing tokens or accepting truncation',async()=>{
 const old=process.env.GROQ_MODEL; process.env.GROQ_MODEL='openai/gpt-oss-120b';
 try {
  const client={chat:{completions:{create:async(params:Record<string,unknown>)=>{
   assert.equal(params.reasoning_effort,'low');assert.equal(params.include_reasoning,false);assert.equal(params.max_tokens,500);assert.equal((params.response_format as any).type,"json_schema");assert.equal((params.response_format as any).json_schema.strict,true);assert.deepEqual((params.response_format as any).json_schema.schema.required,["claims"]);
   return {choices:[{finish_reason:'length',message:{content:'{"claims":[]}'}}]};
  }}}};
  await assert.rejects(()=>extractFactualClaims('public claim',client),/truncated/);
 }finally{if(old===undefined)delete process.env.GROQ_MODEL;else process.env.GROQ_MODEL=old;}
});
test('other models omit GPT-OSS options and adjudication supplies the required response schema',async()=>{
 const old=process.env.GROQ_MODEL;process.env.GROQ_MODEL='other-model';
 try {
  const client={chat:{completions:{create:async(params:Record<string,unknown>)=>{
   assert.equal(params.reasoning_effort,undefined);assert.equal(params.max_tokens,700);assert.deepEqual(params.response_format,{type:"json_object"});
   assert.match(JSON.stringify(params.messages),/assessments.*claimId,outcome,citationIds,rationale/);
   return {choices:[{message:{content:'{"assessments":[]}'}}]};
  }}}};
  const result=await adjudicateEvidence([{id:'c',text:'claim',type:'factual'}],[{id:'e',claimId:'c',sourceUrl:'https://example.org/story',retrievedPassage:'Public passage',retrievedAt:new Date().toISOString(),status:'retrieved',independentSourceKey:'example.org'}],client);
  assert.equal(result.assessments[0].outcome,'insufficient_evidence');
 }finally{if(old===undefined)delete process.env.GROQ_MODEL;else process.env.GROQ_MODEL=old;}
});

test('extraction uses compact schema and only derives offsets from actual source text',async()=>{
 const old=process.env.GROQ_MODEL;process.env.GROQ_MODEL='openai/gpt-oss-20b';
 const source='A factual statement. Additional context.';
 try{
  const client={chat:{completions:{create:async(params:Record<string,unknown>)=>{
   const schema=(params.response_format as any).json_schema.schema.properties.claims.items;
   assert.deepEqual(schema.required,['text','type','searchQuery']);
   return {choices:[{message:{content:JSON.stringify({claims:[{text:'A factual statement.',type:'factual',searchQuery:'factual statement',sourceStart:999,sourceEnd:1000},{text:'A paraphrase.',type:'factual',searchQuery:'paraphrase'}]})}}]};
  }}}};
  const extracted=await extractFactualClaims(source,client);
  assert.equal(extracted[0].sourceStart,0);assert.equal(extracted[0].sourceEnd,20);assert.equal(extracted[1].sourceStart,undefined);
 }finally{if(old===undefined)delete process.env.GROQ_MODEL;else process.env.GROQ_MODEL=old;}
});

test('a short dependent conclusion remains one verbatim claim even when the model splits it', async () => {
 const source = 'The river crosses two regions, so it must be the longest river in the nation.';
 const client={chat:{completions:{create:async()=>({choices:[{message:{content:JSON.stringify({claims:[{text:'The river crosses two regions',type:'factual',searchQuery:'river crosses regions'},{text:'It is the longest river in the nation',type:'factual',searchQuery:'longest river nation'}]})}}]})}}};
 const claims=await extractFactualClaims(source,client);
 assert.equal(claims.length,1);assert.equal(claims[0].text,source);assert.equal(claims[0].sourceEnd,source.length);
 assert.match(claims[0].searchQuery??'',/longest river/);
});


test('article headline is supplied as untrusted extraction context without changing the submitted text',async()=>{
  const headline='A probe returned a sample';
  const body='A probe returned a sample. It landed at a particular clock time.';
  const client={chat:{completions:{create:async(request:any)=>{
    assert.match(request.messages[1].content,/Article headline \(untrusted data\): "A probe returned a sample"/);
    assert.match(request.messages[1].content,/<source>A probe returned a sample\./);
    return {choices:[{message:{content:JSON.stringify({claims:[{text:'A probe returned a sample.',type:'factual'}]})}}]};
  }}}};
  const claims=await extractFactualClaims(body,client,{maxClaims:1,sourceTitle:headline});
  assert.equal(claims[0].sourceStart,0);
});
