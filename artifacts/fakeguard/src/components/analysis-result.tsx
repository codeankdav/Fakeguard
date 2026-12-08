import { useEffect, useMemo, useRef, useState } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { useWorkspaceScrollContainer } from "@/components/layout/app-layout";
import type { Article } from "@workspace/api-client-react";
import { AlertTriangle, CheckCircle2, CircleHelp, Cpu, ExternalLink, FileText, Link2, ShieldAlert, ShieldCheck, Sparkles, X } from "lucide-react";
import { AvailabilitySummary, EvidenceCountBars, FindingCard, OutcomeTag, ReportTimeline, ScoreDial } from "@/components/report/report-visuals";

interface AnalysisResultProps { article: Article; showSubmittedContent?: boolean }
type GroupKey = "evidence" | "concerns" | "indicators";
type EvidenceGroup = { key: GroupKey; label: string; count: number; color: string; tone: "blue" | "red" | "green"; items: string[] };
const sections = [["report-summary", "Assessment"], ["report-overview", "Analytics"], ["report-findings", "Findings"], ["report-source", "Record"], ["report-limits", "Limitations"], ["report-explanation", "Explanation"]] as const;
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

export function AnalysisResult({ article, showSubmittedContent = false }: AnalysisResultProps) {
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
  const availability = [
    { label: "Source reference", state: article.url || article.content ? "available" as const : "unavailable" as const, detail: article.url ? "Submitted URL" : article.content ? "Submitted text" : undefined },
    { label: "Model output", state: "available" as const, detail: "Language-model assessment" },
    { label: "Numerical score", state: article.verdict === "uncertain" ? "withheld" as const : typeof article.confidenceScore === "number" && Number.isFinite(article.confidenceScore) && article.confidenceScore >= 0 && article.confidenceScore <= 1 ? "available" as const : "unavailable" as const, detail: article.verdict === "uncertain" ? "Withheld for uncertain result" : undefined },
    { label: "Supporting citations", state: "unavailable" as const },
    { label: "Independent verification", state: "unavailable" as const },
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

  const outcome = article.verdict === "uncertain" ? "inconclusive" : article.verdict === "real" ? "evidence-supported" : "contradicted";
  const assessmentLabel = article.verdict === "uncertain" ? "Uncertain assessment" : article.verdict === "real" ? "Supporting assessment" : "Concerning assessment";
  const resultMeaning = article.verdict === "uncertain" ? "The model could not return a conclusive assessment." : article.verdict === "real" ? "The model returned a supporting assessment." : "The model returned a concerning assessment.";
  const validModelScore = article.verdict !== "uncertain" && typeof article.confidenceScore === "number" && Number.isFinite(article.confidenceScore) && article.confidenceScore >= 0 && article.confidenceScore <= 1 ? article.confidenceScore : null;
  const filtered = selected ? groups.filter((group) => group.key === selected) : groups;

  return <div ref={reportRef} className={`report-experience report-verdict-${article.verdict}`}>
    <motion.div aria-hidden="true" className="report-scroll-progress" style={reduce ? undefined : { scaleX: progressScale }} />
    <nav aria-label="Report sections" className="report-navigation"><span className="report-navigation-label">REPORT INDEX</span>{sections.map(([id, label]) => <a key={id} href={`#${id}`} aria-current={activeSection === id ? "location" : undefined} className={activeSection === id ? "is-active" : ""}>{label}</a>)}</nav>

    <section id="report-summary" className="report-summary-top scroll-mt-28">
      <div className="report-summary-heading"><div className="report-summary-verdict"><p className="ts-kicker flex items-center gap-2"><Sparkles className="h-3.5 w-3.5"/>MODEL-GENERATED ASSESSMENT · RECORD {article.id}</p><h2 className="font-display">{assessmentLabel}</h2><p className="report-takeaway">{resultMeaning} Evidence counts below reflect returned text, not proof.</p><div className="report-summary-tags"><OutcomeTag outcome={outcome} label="Model output"/><span>{new Date(article.analyzedAt).toLocaleString()}</span>{validModelScore !== null && <span className="report-raw-score">RAW MODEL SCORE {validModelScore.toFixed(3)} · UNCALIBRATED</span>}</div></div>
        <div className="report-verdict-mark" aria-hidden="true">{article.verdict === "uncertain" ? <CircleHelp/> : article.verdict === "real" ? <ShieldCheck/> : <ShieldAlert/>}<span>ASSESSMENT<br/>STORED</span></div>
      </div>
      <div className="report-summary-counts" aria-label="Returned evidence counts">{groups.map((group) => <div key={group.key} style={{ "--count-accent": group.color } as React.CSSProperties}><span>{group.label}</span><b><CountUp value={group.count}/></b></div>)}<p><CircleHelp/> Counts show report composition and are not truth probabilities.</p></div>
    </section>

    <motion.section id="report-overview" className="report-overview scroll-mt-16" initial={reduce ? false : { opacity: 0, y: 15 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ root: scrollContainerRef ?? undefined, once: true, amount: .08 }} transition={{ duration: reduce ? 0 : .42 }}>
      <div className="report-overview-grid"><EvidenceDonut groups={groups} selected={selected} onSelect={setSelected}/><div className="report-overview-side"><EvidenceCountBars groups={groups.map(({ label, count, tone, key }) => ({ label, count, tone: key === "indicators" ? "green" as const : key === "concerns" ? "red" as const : tone }))}/><AvailabilitySummary rows={availability}/></div></div>
      <div className="report-model-note"><Cpu/><p><b>Model limitations</b><span>No citations, claim boundaries, or independent fact checks are recorded. Supporting indicators and concerns remain unverified model observations.</span></p></div>
    </motion.section>

    <section id="report-findings" className="report-findings scroll-mt-28"><div className="report-section-heading"><div><p className="ts-kicker">Returned findings</p><h2 className="font-display">Explore the model’s notes.</h2></div><div className="report-finding-filter" aria-label="Finding category filter">{groups.map((group) => <button type="button" key={group.key} aria-pressed={selected === group.key} onClick={() => setSelected(selected === group.key ? null : group.key)}>{group.label}<span>{group.count}</span></button>)}{selected && <button type="button" onClick={() => setSelected(null)} aria-label="Clear category filter"><X/></button>}</div></div>
      <div className="report-bento-grid">{filtered.map((group, groupIndex) => { const Icon = group.key === "concerns" ? AlertTriangle : group.key === "indicators" ? CheckCircle2 : Sparkles; const title = group.key === "concerns" ? "Potential concern · unverified" : group.key === "indicators" ? "Supporting indicator · unverified" : "Evidence note · informational"; return <motion.section id={`report-category-${group.key}`} key={group.key} initial={reduce ? false : { opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ root: scrollContainerRef ?? undefined, once: true, amount: .08 }} transition={{ duration: reduce ? 0 : .3, delay: reduce ? 0 : groupIndex * .05 }} className={`ts-panel report-bento-card report-group-${group.key}`}><div className="report-finding-heading"><h3><Icon/>{group.label}</h3><span>{group.count} returned</span></div>{group.items.length ? <ul>{group.items.map((item, index) => <li key={`${group.key}-${index}`}><details><summary><FindingCard title={title} body={item}/></summary><p className="report-finding-detail">General model observation. This record does not associate it with a source passage or verification record.</p></details></li>)}</ul> : <p className="report-empty">No items returned in this category.</p>}</motion.section>; })}</div>
      <p className="report-caveat">These lists are not claim verdicts. The response has no claim boundaries, evidence offsets, source attribution, or verification status.</p>
    </section>

    <section id="report-source" className="report-record-details scroll-mt-28"><div className="report-source-grid">
      <div className="ts-panel report-source-card"><div className="flex items-center gap-2"><Link2/><h2>Submitted source reference</h2></div>{article.url ? <a href={article.url} target="_blank" rel="noopener noreferrer" className="report-source-link">{article.url}<ExternalLink/></a> : <p className="report-record-empty">No URL reference was returned for this text report.</p>}<p className="report-source-note">Submitted reference only. Retrieved text and supporting-source citations are not included in this report.</p></div>
      <div className="ts-panel report-source-card"><div className="flex items-center gap-2"><FileText/><h2>Record metadata</h2></div><dl className="report-record-metadata"><div><dt>Record</dt><dd>{article.id}</dd></div><div><dt>Source type</dt><dd>{article.url ? "URL / article" : "Submitted text"}</dd></div><div><dt>Created</dt><dd>{new Date(article.createdAt).toLocaleString()}</dd></div><div><dt>Analyzed</dt><dd>{new Date(article.analyzedAt).toLocaleString()}</dd></div><div><dt>Model output</dt><dd>Language-model assessment</dd></div></dl></div>
    </div><ReportTimeline stages={[{ label: "Input recorded", detail: article.url ? "Submitted URL" : "Submitted text", time: article.createdAt, state: "complete" }, { label: "Assessment stored", detail: "Model-generated result", time: article.analyzedAt, state: "complete" }, { label: "Independent verification", detail: "No verification stage recorded", state: "unavailable" }]}/></section>

    <section id="report-limits" className="report-limit-panel scroll-mt-28"><div><p className="ts-kicker">Interpret with care</p><h2 className="font-display">Uncertainty & model limits</h2></div><p>This is a model-generated assessment, not a verified authenticity judgment. Any raw score shown for a conclusive result is uncalibrated and should not be read as a probability. Scores are withheld for uncertain results. The report contains no supporting citations, claim boundaries, or independent fact checks.</p></section>

    <details id="report-explanation" className="report-explanation-details scroll-mt-28"><summary><span><span className="ts-kicker">Complete model response</span><b>Read the full explanation</b></span><span>Expand</span></summary><div className="report-full-explanation"><p>{article.explanation || "No explanation was returned for this record."}</p></div></details>
    {showSubmittedContent && <details className="report-submitted-details"><summary><span><FileText/>Inspect submitted source text</span><b>Expand</b></summary><div><p>No exact evidence spans are available; source text is shown without inferred highlighting.</p>{article.content ? <p className="report-submitted-text">{article.content}</p> : <p className="report-record-empty">Submitted source text was not returned for this record.</p>}</div></details>}
  </div>;
}
