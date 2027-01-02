import { extractFactualClaims, verifyClaims, adjudicateEvidence } from './verification.service.ts';
import { VerificationProviderError, type VerificationSummary, type FactualClaim, type EvidenceRecord, type ClaimAssessment, type RequestBudget, type SearchProvider, type FactCheckProvider } from './types.ts';
import type { OpenAICompatibleClient } from '../inference/text-inference.service.ts';
export function emptyVerification(enabled: boolean, text: string) {
  return {schemaVersion:'1.0' as const,enabled,status:'unavailable' as VerificationSummary['status'],claims:[] as FactualClaim[],evidence:[] as EvidenceRecord[],assessments:[] as ClaimAssessment[],summary:{schemaVersion:'1.0' as const,status:'unavailable' as VerificationSummary['status'],counts:{supported:0,contradicted:0,mixed:0,insufficient_evidence:0,unavailable:0},text}};
}
export async function runVerification(content: string, client: OpenAICompatibleClient, budget: RequestBudget, providers: {search?:SearchProvider;factCheck?:FactCheckProvider}, investigationId: string, options: {submittedUrl?: string; sourceTitle?: string} = {}) {
  let result=emptyVerification(true,'Verification could not complete. No independent conclusion is available.');
  let stage = 'request budget';
  try {
    if (!providers.search && !providers.factCheck) return emptyVerification(true,'No independent evidence provider is configured.');
    if (!await budget.reserve('extraction',investigationId,4500)) return emptyVerification(true,'Verification request budget is exhausted before claim extraction.');
    stage = 'claim extraction';
    result.claims=await extractFactualClaims(content,client,{maxClaims: options.submittedUrl ? 1 : 3, sourceTitle: options.submittedUrl ? options.sourceTitle : undefined});
    if (!result.claims.some(c=>c.type==='factual')) return {...result,summary:{...result.summary,text:'No checkable factual claims were extracted; no source search was performed.'}};
    // Hold capacity for adjudication before spending the remaining report budget.
    stage = 'adjudication budget';
    if (!await budget.reserve('adjudication',investigationId,5000)) return {...result,summary:{...result.summary,text:'The verification budget is exhausted before evidence retrieval. No conclusive finding is available.'}};
    stage = 'evidence retrieval';
    const collected=await verifyClaims(result.claims,providers,{maxClaims:3,maxSearches:3,maxEvidenceFetches:3,concurrency:2,globalBudget:budget,investigationId,submittedUrl:options.submittedUrl});
    result.evidence=collected.evidence;
    if(collected.status==='unavailable') return {...result,summary:{...result.summary,text:collected.limitation}};
    const usable=result.evidence.some(e=>e.status==='retrieved' && e.retrievedPassage);
    stage = 'evidence adjudication';
    const adjudicated=await adjudicateEvidence(result.claims,result.evidence,client);
    if(!usable) adjudicated.summary.text=collected.limitation;
    if(options.submittedUrl) adjudicated.summary.text += " URL coverage is limited to one central extracted claim; other statements in the article were not checked.";
    return {...result,status:adjudicated.summary.status,...adjudicated};
  } catch(error) {
    const text=error instanceof VerificationProviderError ? ({MISSING_CREDENTIAL:'The evidence provider rejected its credential.',QUOTA_EXHAUSTED:'The evidence provider quota is exhausted.',TIMEOUT:'The evidence provider timed out.',INVALID_RESPONSE:'The evidence provider returned an invalid response.',PROVIDER_FAILURE:'The evidence provider request failed.'}[error.code]) : verificationFailureReason(error, stage);
    return {...result,summary:{...result.summary,text:`${text} No independent conclusion is available.`}};
  }
}

// Only fixed, allowlisted descriptions reach saved reports; never raw provider errors.
export function verificationFailureReason(error: unknown, stage: string): string {
  const failure = error as { status?: number; name?: string; message?: string; code?: string } | null;
  if (failure?.status === 429) return `The model provider quota was exhausted during ${stage}.`;
  if (failure?.status === 401 || failure?.status === 403) return `The model provider rejected access during ${stage}.`;
  if (failure?.status === 400 && failure.code === 'json_validate_failed') return `The model could not generate valid structured output during ${stage}.`;
  if (failure?.status === 400 && failure.code === 'context_length_exceeded') return `The model input exceeded its context limit during ${stage}.`;
  if (failure?.status === 400) return `The model provider rejected the structured request during ${stage}.`;
  if (failure?.name === 'TimeoutError' || failure?.name === 'AbortError') return `Verification timed out during ${stage}.`;
  if (failure?.message === 'Verification model output was truncated.') return `The model response was truncated during ${stage}.`;
  if (failure instanceof SyntaxError || /^Claim extractor returned |^Evidence adjudicator returned /.test(failure?.message ?? '')) return `The model returned invalid structured output during ${stage}.`;
  return `Verification failed during ${stage}.`;
}
