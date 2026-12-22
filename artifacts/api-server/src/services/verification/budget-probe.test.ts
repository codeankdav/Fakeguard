import test from 'node:test';
import assert from 'node:assert/strict';
import { probePreviewBudget } from './budget-probe.ts';
const env = {VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'feature/v1.1-verification',TRUSTSHIELD_REDIS_NAMESPACE:'preview-v11',UPSTASH_REDIS_REST_URL:'https://synthetic.upstash.io',UPSTASH_REDIS_REST_TOKEN:'synthetic'};
test('probe refuses production, other branches, shared namespace and non-TLS endpoints before calls', async () => {
  const original=globalThis.fetch; let calls=0;
  globalThis.fetch=async()=>{calls++;throw new Error('unexpected');};
  try { for(const patch of [{VERCEL_ENV:'production'},{VERCEL_GIT_COMMIT_REF:'main'},{TRUSTSHIELD_REDIS_NAMESPACE:'v1'},{UPSTASH_REDIS_REST_URL:'http://synthetic.upstash.io'},{UPSTASH_REDIS_REST_URL:'https://example.org'}]) await assert.rejects(()=>probePreviewBudget({...env,...patch})); assert.equal(calls,0); }
  finally{globalThis.fetch=original;}
});
test('probe tests concurrent reservations in exactly four expiring dedicated keys',async()=>{
 const original=globalThis.fetch; const keys=new Set<string>(); let calls=0;
 globalThis.fetch=async(_url,init)=>{const command=JSON.parse(String(init?.body))[0];command.slice(3,7).forEach((key:string)=>{assert.match(key,/^probe-[a-f0-9]+:verification:/);keys.add(key);});assert.equal(command.at(-1),'90000');return new Response(JSON.stringify([{result:++calls<=2?1:0}]));};
 try{assert.deepEqual(await probePreviewBudget(env),{status:'passed',accepted:2,denied:1,temporaryKeys:4,expiresWithinHours:25});assert.equal(keys.size,4);assert.equal(calls,3);}
 finally{globalThis.fetch=original;}
});
