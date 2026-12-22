import { and, desc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db, verificationClaims, verificationCitations, verificationEvidence, verificationResults } from "@workspace/db";
import type { ClaimAssessment, EvidenceRecord, FactualClaim, VerificationSummary } from "./types.ts";

export async function persistVerificationResult(input: { articleId: number; userId: string; claims: FactualClaim[]; evidence: EvidenceRecord[]; assessments: ClaimAssessment[]; summary: VerificationSummary }): Promise<string> {
  const resultId = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(verificationResults).values({ id: resultId, articleId: input.articleId, userId: input.userId, schemaVersion: input.summary.schemaVersion, status: input.summary.status, summaryText: input.summary.text });
    if (input.claims.length) await tx.insert(verificationClaims).values(input.claims.map((claim) => {
      const assessment = input.assessments.find((item) => item.claimId === claim.id);
      return { id: claim.id, resultId, claimText: claim.text, claimType: claim.type, outcome: assessment?.outcome ?? "unavailable", rationale: assessment?.rationale ?? "No adjudication was available.", sourceStart: claim.sourceStart, sourceEnd: claim.sourceEnd };
    }));
    if (input.evidence.length) await tx.insert(verificationEvidence).values(input.evidence.map((item) => ({ id: item.id, resultId, claimId: input.claims.some((claim) => claim.id === item.claimId) ? item.claimId : null, sourceUrl: item.sourceUrl, publisher: item.publisher, title: item.title, publishedAt: item.publishedAt ? new Date(item.publishedAt) : undefined, retrievedPassage: item.retrievedPassage, retrievedAt: new Date(item.retrievedAt), status: item.status, independentSourceKey: item.independentSourceKey, error: item.error })));
    const citations = input.assessments.flatMap((assessment) => assessment.citationIds.map((evidenceId) => ({ id: randomUUID(), resultId, claimId: assessment.claimId, evidenceId })));
    if (citations.length) await tx.insert(verificationCitations).values(citations);
  });
  return resultId;
}

export async function getVerificationForOwner(articleId: number, userId: string) {
  const result = await db.select().from(verificationResults).where(and(eq(verificationResults.articleId, articleId), eq(verificationResults.userId, userId))).then((rows) => rows[0]);
  if (!result) return null;
  const [claims, evidence, citations] = await Promise.all([
    db.select().from(verificationClaims).where(eq(verificationClaims.resultId, result.id)),
    db.select().from(verificationEvidence).where(eq(verificationEvidence.resultId, result.id)),
    db.select().from(verificationCitations).where(eq(verificationCitations.resultId, result.id)).orderBy(desc(verificationCitations.createdAt)),
  ]);
  return { ...result, claims: claims.map(claim => ({ ...claim, citationIds: citations.filter(citation => citation.claimId === claim.id).map(citation => citation.evidenceId) })), evidence, citations };
}
