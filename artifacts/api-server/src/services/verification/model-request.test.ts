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
