import { extractFactualClaims, verifyClaims, adjudicateEvidence } from './verification.service.ts';
import { VerificationProviderError, type VerificationSummary, type FactualClaim, type EvidenceRecord, type ClaimAssessment, type RequestBudget, type SearchProvider, type FactCheckProvider } from './types.ts';
import type { OpenAICompatibleClient } from '../inference/text-inference.service.ts';
export function emptyVerification(enabled: boolean, text: string) {
  return {schemaVersion:'1.0' as const,enabled,status:'unavailable' as VerificationSummary['status'],claims:[] as FactualClaim[],evidence:[] as EvidenceRecord[],assessments:[] as ClaimAssessment[],summary:{schemaVersion:'1.0' as const,status:'unavailable' as VerificationSummary['status'],counts:{supported:0,contradicted:0,mixed:0,insufficient_evidence:0,unavailable:0},text}};
}
export async function runVerification(content: string, client: OpenAICompatibleClient, budget: RequestBudget, providers: {search?:SearchProvider;factCheck?:FactCheckProvider}, investigationId: string) {
  let result=emptyVerification(true,'Verification could not complete. No independent conclusion is available.');
  try {
    if (!providers.search && !providers.factCheck) return emptyVerification(true,'No independent evidence provider is configured.');
    if (!await budget.reserve('extraction',investigationId,4500)) return emptyVerification(true,'Verification request budget is exhausted before claim extraction.');
    result.claims=await extractFactualClaims(content,client,{maxClaims:3});
    if (!result.claims.some(c=>c.type==='factual')) return {...result,summary:{...result.summary,text:'No checkable factual claims were extracted; no source search was performed.'}};
    const collected=await verifyClaims(result.claims,providers,{maxClaims:3,maxSearches:3,maxEvidenceFetches:6,concurrency:2,globalBudget:budget,investigationId});
    result.evidence=collected.evidence;
    if(collected.status==='unavailable') return {...result,summary:{...result.summary,text:collected.limitation}};
    const usable=result.evidence.some(e=>e.status==='retrieved' && e.retrievedPassage);
    if(usable && !await budget.reserve('adjudication',investigationId,5000)) return {...result,summary:{...result.summary,text:'Evidence was retrieved, but the adjudication budget is exhausted. No conclusive finding is available.'}};
    const adjudicated=await adjudicateEvidence(result.claims,result.evidence,client);
    if(!usable) adjudicated.summary.text=collected.limitation;
    return {...result,status:adjudicated.summary.status,...adjudicated};
  } catch(error) {
    const text=error instanceof VerificationProviderError ? ({MISSING_CREDENTIAL:'The evidence provider rejected its credential.',QUOTA_EXHAUSTED:'The evidence provider quota is exhausted.',TIMEOUT:'The evidence provider timed out.',INVALID_RESPONSE:'The evidence provider returned an invalid response.',PROVIDER_FAILURE:'The evidence provider request failed.'}[error.code]) : 'Verification could not complete because a budget, extraction, or adjudication stage failed.';
    return {...result,summary:{...result.summary,text:`${text} No independent conclusion is available.`}};
  }
}
