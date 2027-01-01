import test from 'node:test';
import assert from 'node:assert/strict';
import {previewDatabaseTarget,verificationConfigurationChecks} from './readiness.ts';
test('readiness only accepts approved preview database and strict TLS',()=>{
 const base='postgresql://neondb_owner:synthetic@ep-solitary-shadow-birsxrds.c-5.ap-southeast-1.aws.neon.tech/neondb?sslmode=verify-full';
 assert.equal(previewDatabaseTarget(base),true);
 for(const url of [base.replace('verify-full','require'),base+'&host=other',base.replace('/neondb?','/production?'),base.replace('solitary-shadow','other'),base+'&sslmode=disable']) assert.equal(previewDatabaseTarget(url),false);
 assert.equal(previewDatabaseTarget(base.replace('.c-5.','-pooler.c-5.')),true);
});
test('readiness does not expose secrets or mistake configuration for exercised providers',()=>{
 const result=verificationConfigurationChecks({GROQ_API_KEY:'SECRET_A',GOOGLE_FACT_CHECK_API_KEY:'SECRET_B',TRUSTSHIELD_REDIS_NAMESPACE:'v1'});
 assert.equal(result.feature,'disabled');assert.equal(result.dedicatedNamespace,'missing or unsafe');
 assert.doesNotMatch(JSON.stringify(result),/SECRET/);assert.match(result.providerCredentials,/not yet exercised/);
});

test('readiness exposes only validated commit identity and a fixed retrieval revision', () => {
  const checks = verificationConfigurationChecks({VERCEL_GIT_COMMIT_SHA:'a'.repeat(40)});
  assert.equal(checks.servingRevision,'a'.repeat(12));
  assert.equal(checks.retrievalRevision,'authority-comparison-v3');
  assert.equal(verificationConfigurationChecks({VERCEL_GIT_COMMIT_SHA:'SECRET'}).servingRevision,'unavailable');
});
