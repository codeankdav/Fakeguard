import test from 'node:test';
import assert from 'node:assert/strict';
import {runVerification} from './run-verification.ts';
import {VerificationProviderError} from './types.ts';
const client={chat:{completions:{create:async()=>({choices:[{message:{content:JSON.stringify({claims:[{text:'Earth is flat',type:'factual'}]})}}]})}}};
test('budget refusal prevents any extraction or provider call',async()=>{
 let calls=0;const result=await runVerification('text',{chat:{completions:{create:async()=>{calls++;throw Error();}}}},{reserve:async()=>false},{factCheck:{search:async()=>{calls++;return [];}}},'test');
 assert.equal(calls,0);assert.match(result.summary.text,/before claim extraction/);
});
test('provider failure returns a persistent safe reason with no invented citation',async()=>{
 process.env.TRUSTSHIELD_VERIFICATION_ENABLED='true';
 try{const result=await runVerification('Earth is flat',client,{reserve:async()=>true},{factCheck:{search:async()=>{throw new VerificationProviderError('MISSING_CREDENTIAL','secret detail');}}},'test');
 assert.equal(result.status,'unavailable');assert.match(result.summary.text,/rejected its credential/);assert.doesNotMatch(result.summary.text,/secret detail/);assert.equal(result.claims.length,1);assert.equal(result.evidence.length,0);
 }finally{delete process.env.TRUSTSHIELD_VERIFICATION_ENABLED;}
});
test('no matching evidence is distinct from exhausted adjudication and avoids a second model call',async()=>{
 process.env.TRUSTSHIELD_VERIFICATION_ENABLED='true';let calls=0;const counted={chat:{completions:{create:async()=>{calls++;return client.chat.completions.create();}}}};
 try{const result=await runVerification('Earth is flat',counted,{reserve:async()=>true},{factCheck:{search:async()=>[]}},'test');assert.equal(calls,1);assert.equal(result.status,'insufficient_evidence');assert.equal(result.summary.counts.insufficient_evidence,1);assert.match(result.summary.text,/No usable evidence/);assert.doesNotMatch(result.summary.text,/budget/);}finally{delete process.env.TRUSTSHIELD_VERIFICATION_ENABLED;}
});
test('empty claim extraction is an explicit saved outcome',async()=>{
 const empty={chat:{completions:{create:async()=>({choices:[{message:{content:'{"claims":[]}'}}]})}}};
 const result=await runVerification('Opinion',empty,{reserve:async()=>true},{factCheck:{search:async()=>{throw Error('must not search');}}},'test');assert.equal(result.claims.length,0);assert.match(result.summary.text,/No checkable/);
});
