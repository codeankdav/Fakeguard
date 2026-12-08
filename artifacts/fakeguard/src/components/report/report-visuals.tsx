import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { Activity, AlertTriangle, CheckCircle2, CircleHelp, Info, ShieldAlert, ShieldCheck, Signal, XCircle } from "lucide-react";

export type ReportOutcome = "supported" | "inconclusive" | "unavailable" | string;

const outcomeStyles: Record<string, { label: string; icon: typeof Info; className: string }> = {
  supported: { label: "Result returned", icon: Info, className: "border-sky-200/20 bg-sky-200/[0.05] text-sky-100" },
  "evidence-supported": { label: "Evidence supported", icon: ShieldCheck, className: "border-emerald-300/20 bg-emerald-300/[0.06] text-emerald-100" },
  contradicted: { label: "Contradicted", icon: ShieldAlert, className: "border-rose-300/20 bg-rose-300/[0.06] text-rose-100" },
  inconclusive: { label: "Uncertain / conflicting", icon: CircleHelp, className: "border-amber-200/20 bg-amber-100/[0.05] text-amber-100" },
  unavailable: { label: "Unavailable / unverified", icon: XCircle, className: "border-slate-300/15 bg-slate-200/[0.04] text-slate-300" },
  informational: { label: "Informational", icon: Info, className: "border-sky-200/20 bg-sky-200/[0.05] text-sky-100" },
};

export function OutcomeTag({ outcome, label }: { outcome: ReportOutcome; label?: string }) {
  const style = outcomeStyles[outcome] ?? outcomeStyles.informational;
  const Icon = style.icon;
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-medium ${style.className}`}><Icon className="h-3.5 w-3.5" aria-hidden="true" />{label ?? style.label}</span>;
}

export function ScoreDial({ score, label = "Raw model score", note }: { score: unknown; label?: string; note: string }) {
  const gradientId = `report-score-${useId().replaceAll(":", "")}`;
  const valid = typeof score === "number" && Number.isFinite(score) && score >= 0 && score <= 1;
  const value = valid ? score : 0;
  const circumference = 2 * Math.PI * 42;
  return <section className="flex min-w-0 items-center gap-4 rounded-2xl border border-white/[0.08] bg-[#080d16]/65 p-4" aria-label={valid ? `${label}: ${value.toFixed(4)}` : `${label} unavailable`}>
    <div className="relative h-[92px] w-[92px] shrink-0" role="img" aria-label={valid ? `Gauge displays raw score ${value.toFixed(4)} on a zero to one scale` : "Score unavailable"}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90"><circle cx="50" cy="50" r="42" fill="none" stroke="rgba(148,163,184,.16)" strokeWidth="7"/><circle cx="50" cy="50" r="42" fill="none" stroke={`url(#${gradientId})`} strokeWidth="7" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={circumference * (1 - value)} style={{ "--score-target": circumference * (1 - value) } as CSSProperties} className="report-score-arc"/><defs><linearGradient id={gradientId}><stop stopColor="#22d3ee"/><stop offset="1" stopColor="#a78bfa"/></linearGradient></defs></svg>
      <span className="absolute inset-0 grid place-items-center font-mono-tech text-[15px] text-white">{valid ? value.toFixed(3) : "—"}</span>
    </div>
    <div className="min-w-0"><p className="ts-kicker">{label}</p><p className="mt-1 text-sm font-medium text-slate-200">{valid ? "Uncalibrated model output" : "No score recorded"}</p><p className="mt-1 text-[11px] leading-5 text-slate-500">{note}</p></div>
  </section>;
}

export function EvidenceDistribution({ groups }: { groups: Array<{ label: string; count: number; tone: "green" | "red" | "amber" | "blue" | "grey" }> }) {
  const total = groups.reduce((sum, group) => sum + Math.max(0, group.count), 0);
  const tones = { green: "bg-emerald-300", red: "bg-rose-300", amber: "bg-amber-200", blue: "bg-sky-200", grey: "bg-slate-500" };
  return <div className="rounded-2xl border border-white/[0.08] bg-[#080d16]/65 p-4" role="group" aria-label="Evidence distribution">
    <div className="flex items-center justify-between"><p className="ts-kicker">Evidence map</p><span className="font-mono-tech text-[10px] text-slate-500">{total} recorded items</span></div>
    <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-white/[0.06]" aria-hidden="true">{groups.map((group) => <span key={group.label} className={tones[group.tone]} style={{ width: `${total ? group.count / total * 100 : 0}%` }} />)}</div>
    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">{groups.map((group) => { const target = group.label.includes("concerns") ? "concerns" : group.label.includes("indicators") ? "indicators" : "evidence"; return <a key={group.label} href={`#report-category-${target}`} title={`Inspect ${group.label}`} className="inline-flex items-center gap-1.5 rounded-md text-[10px] text-slate-400 transition hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-200"><i className={`h-2 w-2 rounded-full ${tones[group.tone]}`} aria-hidden="true" />{group.label}<b className="font-mono-tech text-slate-200">{group.count}</b></a>; })}</div>
  </div>;
}

const evidenceColors = ["#f5c76e", "#69dce8", "#79d9b2"];

export function EvidenceComposition({ groups }: { groups: Array<{ label: string; count: number }> }) {
  const total = groups.reduce((sum, group) => sum + group.count, 0);
  const radius = 39;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  return <div className="report-visual-card report-composition-card">
    <div className="report-visual-heading"><div><p className="ts-kicker">Evidence composition</p><h3>Returned report items</h3></div><span className="report-data-tag">COUNTS ONLY</span></div>
    <div className="report-composition-body">
      <div className="report-donut" role="img" aria-label={`Evidence composition, ${groups.map((group) => `${group.label}: ${group.count}`).join(", ")}`}>
        <svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r={radius} fill="none" stroke="rgba(148,163,184,.14)" strokeWidth="9" />{total > 0 && groups.map((group, index) => {
          const length = circumference * (group.count / total);
          const segment = <circle key={group.label} cx="50" cy="50" r={radius} fill="none" stroke={evidenceColors[index % evidenceColors.length]} strokeWidth="9" strokeDasharray={`${Math.max(0, length - 2)} ${circumference}`} strokeDashoffset={-offset} strokeLinecap="round" transform="rotate(-90 50 50)" />;
          offset += length;
          return segment;
        })}</svg>
        <span><b>{total}</b><small>items</small></span>
      </div>
      <div className="report-composition-legend">{groups.map((group, index) => <div key={group.label}><span><i style={{ backgroundColor: evidenceColors[index % evidenceColors.length] }} />{group.label}</span><b>{group.count}</b></div>)}</div>
    </div>
    <p className="report-visual-footnote">Composition uses only the returned note, concern, and indicator counts.</p>
  </div>;
}

export function AvailabilitySummary({ rows }: { rows: Array<{ label: string; state: "available" | "withheld" | "unavailable"; detail?: string }> }) {
  const available = rows.filter((row) => row.state === "available").length;
  const unavailable = rows.length - available;
  return <div className="report-visual-card report-availability-card">
    <div className="report-visual-heading"><div><p className="ts-kicker">Record coverage</p><h3>Available vs unavailable</h3></div><span className="report-data-tag">{available} / {rows.length} AVAILABLE</span></div>
    <div className="report-availability-track" role="img" aria-label={`${available} of ${rows.length} record fields available; ${unavailable} withheld or unavailable`}><span style={{ width: `${rows.length ? available / rows.length * 100 : 0}%` }} /></div>
    <div className="report-availability-rows">{rows.map((row) => <div key={row.label} className={`report-availability-row is-${row.state}`}><span><i />{row.label}{row.detail && <small>{row.detail}</small>}</span><b>{row.state === "available" ? "Available" : row.state === "withheld" ? "Withheld" : "Unavailable"}</b></div>)}</div>
  </div>;
}

export function EvidenceCountBars({ groups }: { groups: Array<{ label: string; count: number; tone: "green" | "red" | "amber" | "blue" | "grey" }> }) {
  const max = Math.max(1, ...groups.map((group) => group.count));
  const tones = { green: "#79d9b2", red: "#fb7185", amber: "#f5c76e", blue: "#69dce8", grey: "#94a3b8" };
  return <div className="report-visual-card report-count-card">
    <div className="report-visual-heading"><div><p className="ts-kicker">Evidence categories</p><h3>Returned item counts</h3></div><span className="report-data-tag">FROM THIS RECORD</span></div>
    <div className="report-count-bars">{groups.map((group) => <div key={group.label} className="report-count-row"><div><span>{group.label}</span><b>{group.count}</b></div><div className="report-count-track" role="img" aria-label={`${group.label}: ${group.count}`}><i style={{ width: `${group.count / max * 100}%`, backgroundColor: tones[group.tone] }} /></div></div>)}</div>
  </div>;
}

export function SummaryMetric({ label, value, tone, detail }: { label: string; value: string | number; tone: "amber" | "teal" | "cyan" | "slate"; detail: string }) {
  return <div className={`report-summary-metric is-${tone}`}><span>{label}</span><b>{value}</b><small>{detail}</small></div>;
}

export function FindingCard({ title, body, tone = "blue", icon, children }: { title: string; body?: string; tone?: "green" | "red" | "amber" | "blue" | "grey"; icon?: ReactNode; children?: ReactNode }) {
  const tones = { green: "border-emerald-300/15 bg-emerald-300/[0.035]", red: "border-rose-300/15 bg-rose-300/[0.035]", amber: "border-amber-200/15 bg-amber-100/[0.035]", blue: "border-sky-200/15 bg-sky-200/[0.035]", grey: "border-white/[0.07] bg-white/[0.02]" };
  const Icon = tone === "green" ? CheckCircle2 : tone === "red" ? ShieldAlert : tone === "amber" ? AlertTriangle : tone === "grey" ? XCircle : Activity;
  return <article className={`rounded-xl border p-4 ${tones[tone]}`}><div className="flex items-start gap-3"><span className="mt-0.5 text-slate-300">{icon ?? <Icon className="h-4 w-4" aria-hidden="true" />}</span><div className="min-w-0 flex-1"><h3 className="text-sm font-medium text-slate-100">{title}</h3>{body && <p className="mt-1 text-xs leading-5 text-slate-400">{body}</p>}{children}</div></div></article>;
}

export function ReportTimeline({ stages }: { stages: Array<{ label: string; detail?: string; time?: string; state: "complete" | "uncertain" | "unavailable" }> }) {
  const icon = { complete: CheckCircle2, uncertain: CircleHelp, unavailable: XCircle };
  const color = { complete: "text-sky-200", uncertain: "text-amber-200", unavailable: "text-slate-500" };
  return <ol className="flex flex-wrap gap-x-0 gap-y-3 rounded-2xl border border-white/[0.08] bg-[#080d16]/65 p-4" aria-label="Recorded analysis stages">{stages.map((stage, index) => { const Icon = icon[stage.state]; return <li key={`${stage.label}-${index}`} className="relative flex min-w-[150px] flex-1 items-start gap-2 pr-3"><Icon className={`mt-0.5 h-4 w-4 shrink-0 ${color[stage.state]}`} aria-hidden="true"/><div><p className="text-xs font-medium text-slate-200">{stage.label}</p>{stage.detail && <p className="mt-1 text-[10px] leading-4 text-slate-500">{stage.detail}</p>}{stage.time && <time className="mt-1 block font-mono-tech text-[9px] text-slate-600">{new Date(stage.time).toLocaleString()}</time>}</div></li>; })}</ol>;
}

export function ExpandableEvidence({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <details className="group rounded-xl border border-white/[0.08] bg-white/[0.02]" open={open} onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}><summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 [&::-webkit-details-marker]:hidden"><span><span className="block text-sm font-medium text-slate-200">{title}</span><span className="mt-1 block text-[11px] text-slate-500">{description}</span></span><span className="text-xs text-cyan-100">{open ? "Close" : "Inspect"}</span></summary><div className="border-t border-white/[0.06] p-4">{children}</div></details>;
}

export interface PersistedObservation { id: string; category?: string; method?: string; status?: string; observation?: string; measurements?: Record<string, unknown>; limitations?: string }
export function parsePersistedObservations(evidence: unknown): PersistedObservation[] {
  if (!Array.isArray(evidence)) return [];
  return evidence.flatMap((entry): PersistedObservation[] => {
    if (typeof entry !== "string") return [];
    try { const parsed: unknown = JSON.parse(entry); if (parsed && typeof parsed === "object" && "id" in parsed && "measurements" in parsed) return [parsed as PersistedObservation]; }
    catch { /* Flat descriptive evidence is intentionally not parsed into measurements. */ }
    return [];
  });
}

export function MetricBar({ label, value, max, unit = "" }: { label: string; value: number | null; max: number; unit?: string }) {
  const valid = typeof value === "number" && Number.isFinite(value) && value >= 0;
  const width = valid && max > 0 ? Math.min(100, value / max * 100) : 0;
  return <div className="space-y-1.5"><div className="flex justify-between gap-2 text-[11px]"><span className="text-slate-400">{label}</span><span className="font-mono-tech text-slate-200">{valid ? `${value.toLocaleString()}${unit}` : "Unavailable"}</span></div><div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]" role="img" aria-label={`${label}: ${valid ? `${value}${unit}` : "unavailable"}`}><div className="h-full rounded-full bg-gradient-to-r from-cyan-300 to-violet-300 transition-[width] duration-700 motion-reduce:transition-none" style={{ width: `${width}%` }} /></div></div>;
}
