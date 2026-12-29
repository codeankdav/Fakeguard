import { useEffect, useMemo, useRef, useState } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { useWorkspaceScrollContainer } from "@/components/layout/app-layout";
import type { Article } from "@workspace/api-client-react";
import { AlertTriangle, CheckCircle2, CircleHelp, Cpu, ExternalLink, FileText, Link2, ShieldAlert, ShieldCheck, Sparkles, X } from "lucide-react";
import { AvailabilitySummary, EvidenceCountBars, FindingCard, OutcomeTag, ReportTimeline, ScoreDial } from "@/components/report/report-visuals";

interface AnalysisResultProps { article: Article; showSubmittedContent?: boolean; verificationLoading?: boolean; verificationError?: boolean }
type VerificationOutcome = "supported" | "contradicted" | "mixed" | "insufficient_evidence" | "unavailable";
type VerificationView = { status: string; claims: Array<{ id: string; text: string; outcome: VerificationOutcome; rationale?: string; citationIds: string[] }>; evidence: Array<{ id: string; claimId: string; sourceUrl: string; publisher?: string; title?: string; publishedAt?: string; retrievedAt?: string; retrievedPassage: string; status: string }>; summary?: string };
const safeEvidenceHref = (value: string) => { try { const url = new URL(value); return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null; } catch { return null; } };
const normalizeVerification = (value: unknown): VerificationView | null => {
  if (!value || typeof value !== "object") return null;
  const wrapper = value as Record<string, unknown>;
  const raw = wrapper.verification && typeof wrapper.verification === "object" ? wrapper.verification as Record<string, unknown> : wrapper;
  const rawClaims = Array.isArray(raw.claims) ? raw.claims : [];
  const assessments = Array.isArray(raw.assessments) ? raw.assessments : [];
  const assessmentByClaim = new Map(assessments.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object")).map((item) => [String(item.claimId ?? ""), item]));
  const claims = rawClaims.flatMap((item, index) => { if (!item || typeof item !== "object") return []; const claim = item as Record<string, unknown>; const id = String(claim.id ?? `claim-${index + 1}`); const assessment = assessmentByClaim.get(id); const outcome = String(claim.outcome ?? assessment?.outcome ?? "unavailable") as VerificationOutcome; const validOutcome: VerificationOutcome = ["supported", "contradicted", "mixed", "insufficient_evidence", "unavailable"].includes(outcome) ? outcome : "unavailable"; return [{ id, text: String(claim.text ?? claim.claimText ?? "").trim(), outcome: validOutcome, rationale: typeof claim.rationale === "string" ? claim.rationale : typeof assessment?.rationale === "string" ? assessment.rationale : undefined, citationIds: Array.isArray(claim.citationIds) ? claim.citationIds.map(String) : Array.isArray(assessment?.citationIds) ? assessment.citationIds.map(String) : [] }]; }).filter((claim) => claim.text);
  const evidence = (Array.isArray(raw.evidence) ? raw.evidence : []).flatMap((item) => { if (!item || typeof item !== "object") return []; const record = item as Record<string, unknown>; const passage = typeof record.retrievedPassage === "string" ? record.retrievedPassage.trim() : ""; const sourceUrl = typeof record.sourceUrl === "string" ? record.sourceUrl : ""; if (!passage || !sourceUrl) return []; return [{ id: String(record.id ?? ""), claimId: String(record.claimId ?? ""), sourceUrl, publisher: typeof record.publisher === "string" ? record.publisher : undefined, title: typeof record.title === "string" ? record.title : undefined, publishedAt: typeof record.publishedAt === "string" ? record.publishedAt : undefined, retrievedAt: typeof record.retrievedAt === "string" ? record.retrievedAt : undefined, retrievedPassage: passage, status: String(record.status ?? "retrieved") }]; });
  return { status: String(raw.status ?? "unavailable"), claims, evidence, summary: typeof raw.summaryText === "string" ? raw.summaryText : typeof (raw.summary as Record<string, unknown> | undefined)?.text === "string" ? String((raw.summary as Record<string, unknown>).text) : undefined };
};
const verificationOutcomeLabel: Record<VerificationOutcome, string> = { supported: "Supported", contradicted: "Contradicted", mixed: "Mixed evidence", insufficient_evidence: "Insufficient evidence", unavailable: "Unavailable" };
type GroupKey = "evidence" | "concerns" | "indicators";
type EvidenceGroup = { key: GroupKey; label: string; count: number; color: string; tone: "blue" | "red" | "green"; items: string[] };
const sections = [["report-summary", "Assessment"], ["report-verification", "Verification"], ["report-overview", "Analytics"], ["report-findings", "Findings"], ["report-source", "Record"], ["report-limits", "Limitations"], ["report-explanation", "Explanation"]] as const;
const safeList = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0) : [];

function CountUp({ value, className = "" }: { value: number; className?: string }) {
  const reduced = useReducedMotion();
  const motionValue = useMotionValue(reduced ? value : 0);
  const rounded = useTransform(motionValue, (current) => Math.round(current).toLocaleString());
  const [text, setText] = useState(reduced ? value.toLocaleString() : "0");
  useEffect(() => {
    const unsubscribe = rounded.on("change", setText);
    if (reduced) motionValue.set(value);
    else { const control = animate(motionValue, value, { duration: .85, ease: "easeOut" }); return () => { unsubscribe(); control.stop(); }; }
    return unsubscribe;
  }, [motionValue, rounded, reduced, value]);
  return <span className={className}>{text}</span>;
}

function EvidenceDonut({ groups, selected, onSelect }: { groups: EvidenceGroup[]; selected: GroupKey | null; onSelect: (key: GroupKey | null) => void }) {
  const total = groups.reduce((sum, group) => sum + group.count, 0);
  const radius = 43;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return <section className="report-visual-card report-donut-card" aria-labelledby="composition-title">
    <div className="report-visual-heading"><div><p className="ts-kicker">Evidence composition</p><h3 id="composition-title">Returned report items</h3></div><span className="report-data-tag">COUNTS ONLY</span></div>
    <div className="report-composition-body">
      <div className="report-donut report-donut-large" role="group" aria-label="Interactive evidence composition chart">
        <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r={radius} fill="none" stroke="rgba(148,163,184,.15)" strokeWidth="10" />{groups.map((group) => {
          const length = total ? circumference * group.count / total : 0;
          const start = offset;
          offset += length;
          if (!group.count || !total) return null;
          return <circle key={group.key} className={`report-donut-segment${selected && selected !== group.key ? " is-muted" : ""}`} cx="50" cy="50" r={radius} fill="none" stroke={group.color} strokeWidth="10" strokeDasharray={`${Math.max(0, length - 2)} ${circumference}`} strokeDashoffset={-start} style={{ "--segment-offset": `${-start}px` } as React.CSSProperties} strokeLinecap="round" transform="rotate(-90 50 50)" tabIndex={0} role="button" aria-label={`${group.label}: ${group.count} returned items. Activate to filter findings.`} onClick={() => onSelect(selected === group.key ? null : group.key)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(selected === group.key ? null : group.key); } }}><title>{group.label}: {group.count} returned items</title></circle>;
        })}</svg>
        <span><b><CountUp value={total}/></b><small>returned items</small></span>
      </div>
      <div className="report-composition-legend" role="group" aria-label="Filter findings by evidence category">{groups.map((group) => <button key={group.key} type="button" title={`${group.label}: ${group.count} returned items. Activate to filter findings.`} aria-pressed={selected === group.key} onClick={() => onSelect(selected === group.key ? null : group.key)} className={`report-legend-button${selected === group.key ? " is-selected" : ""}`}><span><i style={{ backgroundColor: group.color }} />{group.label}</span><b><CountUp value={group.count}/></b></button>)}</div>
    </div>
    <p className="report-visual-footnote">Counts describe model-returned notes only. They do not indicate truth, probability, or independent verification.</p>
  </section>;
}

function VerificationPanel({ value, loading, error }: { value: unknown; loading?: boolean; error?: boolean }) {
  const verification = normalizeVerification(value);
  if (loading) return <section id="report-verification" className="report-verification-panel ts-panel" aria-busy="true"><p className="ts-kicker">Independent verification</p><h2 className="font-display">Checking claim evidence…</h2><div className="verification-loading" aria-hidden="true"><span/><span/><span/></div><p className="report-caveat">Your model assessment remains available while we load any saved verification evidence.</p></section>;
  if (error) return <section id="report-verification" className="report-verification-panel ts-panel"><p className="ts-kicker">Independent verification</p><h2 className="font-display">Verification unavailable</h2><p>We could not load verification for this report. This does not mean the claim is true or false.</p><p className="report-caveat">Reload this page to try loading it again. If it remains unavailable, review the submitted content and compare the claim with primary sources before relying on it.</p><a className="ts-focus-ring inline-flex mt-4 text-sm text-cyan-200 underline underline-offset-4" href="#report-source">Review submitted content</a></section>;
  if (!verification || !verification.claims.length) return <section id="report-verification" className="report-verification-panel ts-panel"><p className="ts-kicker">Independent verification</p><h2 className="font-display">Verification is not available</h2><p>{verification?.summary ?? "No independent verification result is saved for this report. The model observations above have not been independently verified."}</p><p className="report-caveat">Check the exact claim, its date, and its context against primary sources. An uncertain assessment is not evidence that the claim is false.</p><a className="ts-focus-ring inline-flex mt-4 text-sm text-cyan-200 underline underline-offset-4" href="#report-source">Review submitted content</a></section>;
  const counts = verification.claims.reduce<Record<VerificationOutcome, number>>((acc, claim) => { acc[claim.outcome] += 1; return acc; }, { supported: 0, contradicted: 0, mixed: 0, insufficient_evidence: 0, unavailable: 0 });
  const partial = verification.status === "partial" || counts.unavailable > 0;
  return <section id="report-verification" className="report-verification-panel ts-panel"><div className="report-section-heading"><div><p className="ts-kicker">Independent verification · claim coverage</p><h2 className="font-display">Evidence, claim by claim.</h2></div><span className={`verification-status verification-status-${verification.status}`}>{partial ? "Partial result" : verification.status.replaceAll("_", " ")}</span></div><p className="verification-summary">{verification.summary || "Each outcome reflects only validated retrieved evidence. Missing evidence is not treated as proof of misinformation."}</p><div className="verification-distribution" aria-label="Claim outcome counts">{(Object.keys(verificationOutcomeLabel) as VerificationOutcome[]).map((outcome) => <div key={outcome} className={`verification-count verification-count-${outcome}`}><span>{verificationOutcomeLabel[outcome]}</span><b>{counts[outcome]}</b><i style={{ width: `${verification.claims.length ? counts[outcome] / verification.claims.length * 100 : 0}%` }} /></div>)}</div><div className="verification-claims">{verification.claims.map((claim) => { const evidence = verification.evidence.filter(item => item.claimId === claim.id && item.status === "retrieved"); return <details key={claim.id} className="verification-claim"><summary><span className={`verification-outcome verification-outcome-${claim.outcome}`}>{verificationOutcomeLabel[claim.outcome]}</span><span className="verification-claim-text">{claim.text}</span><span aria-hidden="true">⌄</span></summary><div className="verification-claim-body"><p>{claim.rationale || "No additional rationale was recorded."}</p>{evidence.length > 0 && <p>Retrieved context is shown for inspection. It is not proof of this claim; the assessment may remain inconclusive.</p>}{evidence.length ? <div className="verification-evidence-grid">{evidence.map((item) => { const href = safeEvidenceHref(item.sourceUrl); return <article key={item.id} className="verification-evidence-card"><div className="verification-evidence-meta"><span>{item.publisher || "Publisher unavailable"}</span><span>{claim.citationIds.includes(item.id) ? claim.outcome === "insufficient_evidence" ? "Relevant evidence" : "Cited in assessment" : "Retrieved context"}</span>{item.publishedAt && <time dateTime={item.publishedAt}>Published {new Date(item.publishedAt).toLocaleDateString()}</time>}</div><h4>{item.title || "Retrieved evidence"}</h4><blockquote>{item.retrievedPassage}</blockquote><div className="verification-evidence-footer"><span>{item.retrievedAt ? `Retrieved ${new Date(item.retrievedAt).toLocaleDateString()}` : "Retrieved passage"}</span>{href && item.status === "retrieved" ? <a href={href} target="_blank" rel="noopener noreferrer">Open source <ExternalLink aria-hidden="true"/></a> : <span>{item.status === "retrieved" ? "Source link unavailable" : item.status.replaceAll("_", " ")}</span>}</div></article>; })}</div> : <p className="verification-no-evidence">No independently retrieved evidence is attached to this claim.</p>}</div></details>; })}</div></section>;
}

export function AnalysisResult({ article, showSubmittedContent = false, verificationLoading = false, verificationError = false }: AnalysisResultProps) {
  const [selected, setSelected] = useState<GroupKey | null>(null);
  const [activeSection, setActiveSection] = useState<string>("report-summary");
  const reportRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useWorkspaceScrollContainer();
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ container: scrollContainerRef ?? undefined, target: reportRef, offset: ["start start", "end end"] });
  const progressScale = useTransform(scrollYProgress, [0, 1], [0, 1]);
  const observations = safeList(article.evidence);
  const concerns = safeList(article.redFlags);
  const indicators = safeList(article.positiveIndicators);
  const groups = useMemo<EvidenceGroup[]>(() => [
    { key: "evidence", label: "Evidence notes", count: observations.length, color: "#38BDF8", tone: "blue", items: observations },
    { key: "concerns", label: "Potential concerns", count: concerns.length, color: "#FB7185", tone: "red", items: concerns },
    { key: "indicators", label: "Positive indicators", count: indicators.length, color: "#34D399", tone: "green", items: indicators },
  ], [observations, concerns, indicators]);
  const total = groups.reduce((sum, group) => sum + group.count, 0);
  const verification = normalizeVerification(article.verification);
  const hasVerification = Boolean(verification?.claims.some(claim => claim.outcome !== "unavailable"));
  const hasCitations = Boolean(verification?.claims.some(claim => claim.citationIds.length > 0));
  const availability = [
    { label: "Source reference", state: article.url || article.content ? "available" as const : "unavailable" as const, detail: article.url ? "Submitted URL" : article.content ? "Submitted text" : undefined },
    { label: "Model output", state: "available" as const, detail: "Language-model assessment" },
    { label: "Numerical score", state: "withheld" as const, detail: "Withheld for V1.1 evidence-constrained assessment" },
    { label: "Assessment citations", state: hasCitations ? "available" as const : "unavailable" as const },
    { label: "Independent verification", state: hasVerification ? "available" as const : "unavailable" as const, detail: verification?.status.replaceAll("_", " ") },
  ];

  useEffect(() => {
    const nodes = sections.map(([id]) => document.getElementById(id)).filter((node): node is HTMLElement => Boolean(node));
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (visible) setActiveSection(visible.target.id);
    }, { root: scrollContainerRef?.current ?? null, rootMargin: "-22% 0px -62% 0px", threshold: [0, .15, .4, .7] });
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [scrollContainerRef]);

  const verificationStatus = verification?.status as VerificationOutcome | undefined;
  const evidenceOutcome = verificationStatus === "supported" ? "evidence-supported" : verificationStatus === "contradicted" ? "contradicted" : "inconclusive";
  const outcome = verification ? evidenceOutcome : article.verdict === "real" ? "evidence-supported" : article.verdict === "fake" ? "contradicted" : "inconclusive";
  const assessmentLabel = verificationLoading ? "Loading independent verification" : verification ? verificationOutcomeLabel[verificationStatus ?? "unavailable"] ?? "Verification unavailable" : "AI observations";
  const resultMeaning = verificationLoading ? "Retrieving the saved claim outcomes." : verification ? verification.summary ?? "Review the sources and claim assessments below." : "Review the submitted material and model observations. Independent verification is unavailable for this record.";
  const reportTone = outcome === "evidence-supported" ? "real" : outcome === "contradicted" ? "fake" : "uncertain";
  const filtered = selected ? groups.filter((group) => group.key === selected) : groups;
  const reportCounts = verification ? [
    {key: "claims",label: "Claims extracted",count: verification.claims.length,color: "#38BDF8"},
    {key: "sources",label: "Retrieved sources",count: new Set(verification.evidence.filter(item=>item.status==="retrieved").map(item=>item.sourceUrl)).size,color: "#34D399"},
    {key: "citations",label: "Cited sources",count: new Set(verification.claims.flatMap(claim=>claim.citationIds)).size,color: "#A78BFA"},
  ] : groups;

  return <div ref={reportRef} className={`report-experience report-verdict-${reportTone}`}>
    <motion.div aria-hidden="true" className="report-scroll-progress" style={reduce ? undefined : { scaleX: progressScale }} />
    <nav aria-label="Report sections" className="report-navigation"><span className="report-navigation-label">REPORT INDEX</span>{sections.map(([id, label]) => <a key={id} href={`#${id}`} aria-current={activeSection === id ? "location" : undefined} className={activeSection === id ? "is-active" : ""}>{label}</a>)}</nav>

    <section id="report-summary" className="report-summary-top scroll-mt-28">
      <div className="report-summary-heading"><div className="report-summary-verdict"><p className="ts-kicker flex items-center gap-2"><Sparkles className="h-3.5 w-3.5"/>{verification ? "INDEPENDENT VERIFICATION" : "INVESTIGATION"} · RECORD {article.id}</p><h2 className="font-display">{assessmentLabel}</h2><p className="report-takeaway">{resultMeaning}</p><div className="report-summary-tags"><OutcomeTag outcome={outcome} label={verification ? "Claim outcome" : "Model observations"}/><span>{new Date(article.analyzedAt).toLocaleString()}</span></div></div>
        <div className="report-verdict-mark" aria-hidden="true">{reportTone === "uncertain" ? <CircleHelp/> : reportTone === "real" ? <ShieldCheck/> : <ShieldAlert/>}<span>ASSESSMENT<br/>STORED</span></div>
      </div>
      <div className="report-summary-counts" aria-label="Returned evidence counts">{reportCounts.map((group) => <div key={group.key} style={{ "--count-accent": group.color } as React.CSSProperties}><span>{group.label}</span><b>{verification ? group.count.toLocaleString() : <CountUp value={group.count}/>}</b></div>)}<p><CircleHelp/> {verification ? "Counts reflect saved claim and source records." : "Counts show report composition and are not truth probabilities."}</p></div>
    </section>

    <VerificationPanel value={article.verification} loading={verificationLoading} error={verificationError}/>

    <motion.section id="report-overview" className="report-overview scroll-mt-16" initial={reduce ? false : { opacity: 0, y: 15 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ root: scrollContainerRef ?? undefined, once: true, amount: .08 }} transition={{ duration: reduce ? 0 : .42 }}>
      <div className="report-overview-grid"><EvidenceDonut groups={groups} selected={selected} onSelect={setSelected}/><div className="report-overview-side"><EvidenceCountBars groups={groups.map(({ label, count, tone, key }) => ({ label, count, tone: key === "indicators" ? "green" as const : key === "concerns" ? "red" as const : tone }))}/><AvailabilitySummary rows={availability}/></div></div>
      <div className="report-model-note"><Cpu/><p><b>Model limitations</b><span>The model notes in this section are unverified observations. Review the verification section for recorded claim assessments and citations.</span></p></div>
    </motion.section>

    <section id="report-findings" className="report-findings scroll-mt-28"><div className="report-section-heading"><div><p className="ts-kicker">Returned findings</p><h2 className="font-display">Explore the model’s notes.</h2></div><div className="report-finding-filter" aria-label="Finding category filter">{groups.map((group) => <button type="button" key={group.key} aria-pressed={selected === group.key} onClick={() => setSelected(selected === group.key ? null : group.key)}>{group.label}<span>{group.count}</span></button>)}{selected && <button type="button" onClick={() => setSelected(null)} aria-label="Clear category filter"><X/></button>}</div></div>
      <div className="report-bento-grid">{filtered.map((group, groupIndex) => { const Icon = group.key === "concerns" ? AlertTriangle : group.key === "indicators" ? CheckCircle2 : Sparkles; const title = group.key === "concerns" ? "Potential concern · unverified" : group.key === "indicators" ? "Supporting indicator · unverified" : "Evidence note · informational"; return <motion.section id={`report-category-${group.key}`} key={group.key} initial={reduce ? false : { opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ root: scrollContainerRef ?? undefined, once: true, amount: .08 }} transition={{ duration: reduce ? 0 : .3, delay: reduce ? 0 : groupIndex * .05 }} className={`ts-panel report-bento-card report-group-${group.key}`}><div className="report-finding-heading"><h3><Icon/>{group.label}</h3><span>{group.count} returned</span></div>{group.items.length ? <ul>{group.items.map((item, index) => <li key={`${group.key}-${index}`}><details><summary><FindingCard title={title} body={item}/></summary><p className="report-finding-detail">General model observation. This record does not associate it with a source passage or verification record.</p></details></li>)}</ul> : <p className="report-empty">No items returned in this category.</p>}</motion.section>; })}</div>
      <p className="report-caveat">These lists are not claim verdicts. The response has no claim boundaries, evidence offsets, source attribution, or verification status.</p>
    </section>

    <section id="report-source" className="report-record-details scroll-mt-28"><div className="report-source-grid">
      <div className="ts-panel report-source-card"><div className="flex items-center gap-2"><Link2/><h2>Submitted source reference</h2></div>{article.url ? <a href={article.url} target="_blank" rel="noopener noreferrer" className="report-source-link">{article.url}<ExternalLink/></a> : <p className="report-record-empty">No URL reference was returned for this text report.</p>}<p className="report-source-note">A source reference is not independent corroboration. Inspect the saved source text below when available; independent citations belong in the verification section.</p></div>
      <div className="ts-panel report-source-card"><div className="flex items-center gap-2"><FileText/><h2>Record metadata</h2></div><dl className="report-record-metadata"><div><dt>Record</dt><dd>{article.id}</dd></div><div><dt>Source type</dt><dd>{article.url ? "URL / article" : "Submitted text"}</dd></div><div><dt>Created</dt><dd>{new Date(article.createdAt).toLocaleString()}</dd></div><div><dt>Analyzed</dt><dd>{new Date(article.analyzedAt).toLocaleString()}</dd></div><div><dt>Model output</dt><dd>Language-model assessment</dd></div></dl></div>
    </div><ReportTimeline stages={[{ label: "Input recorded", detail: article.url ? "Submitted URL" : "Submitted text", time: article.createdAt, state: "complete" }, { label: "Assessment stored", detail: "Model-generated result", time: article.analyzedAt, state: "complete" }, { label: "Independent verification", detail: verification?.summary ?? "No verification stage recorded", state: hasVerification ? "complete" : "unavailable" }]}/></section>

    <section id="report-limits" className="report-limit-panel scroll-mt-28"><div><p className="ts-kicker">Interpret with care</p><h2 className="font-display">Uncertainty & model limits</h2></div><p>This is a model-generated assessment, not a verified authenticity judgment. Any raw score shown for a conclusive result is uncalibrated and should not be read as a probability. Scores are withheld for uncertain results. Independent claim outcomes and retrieved source passages are shown separately in the verification section.</p></section>

    <details id="report-explanation" className="report-explanation-details scroll-mt-28"><summary><span><span className="ts-kicker">Complete model response</span><b>Read the full explanation</b></span><span>Expand</span></summary><div className="report-full-explanation"><p>{article.explanation || "No explanation was returned for this record."}</p></div></details>
    {showSubmittedContent && <details className="report-submitted-details"><summary><span><FileText/>Inspect submitted source text</span><b>Expand</b></summary><div><p>This is the text saved for this assessment, shown without inferred highlighting. Source excerpts establish what the text says, not whether its claims are true.</p>{article.content ? <p className="report-submitted-text">{article.content}</p> : <p className="report-record-empty">Submitted source text was not returned for this record.</p>}</div></details>}
  </div>;
}
