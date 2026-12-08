import type { ReactNode } from "react";
import { Link } from "wouter";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export function ReportFrame({ modality, title, analysisId, createdAt, executionStatus, progress, jobs, actions, children }: { modality: string; title?: string | null; analysisId?: string; createdAt?: string; executionStatus?: string; progress?: number | null; jobs?: { jobType: string; executionStatus: string; progress: number | null; errorCode: string | null }[]; actions?: ReactNode; children: ReactNode }) {
  return <div className="report-frame mx-auto max-w-[1440px] space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-3"><Link href="/dashboard" className={`${buttonVariants({ variant: "ghost", size: "sm" })} -ml-2 text-slate-400 hover:text-white`}><ArrowLeft className="mr-2 h-4 w-4" />Investigation history</Link><Badge variant="outline" className="border-cyan-200/15 bg-cyan-200/[0.03] font-mono-tech text-[9px] uppercase tracking-wider text-cyan-100/80">{modality} evidence report</Badge></div>
    <header className="report-record-strip"><div><p className="ts-kicker">Evidence record / {modality}</p><h1 className="mt-1 truncate text-sm font-medium text-slate-200">{title || `${modality} investigation report`}</h1><div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono-tech text-[9px] text-slate-500">{analysisId && <span>RECORD {analysisId}</span>}{createdAt && <span>{new Date(createdAt).toLocaleString()}</span>}{executionStatus && <span>{executionStatus}</span>}</div></div>{actions && <div>{actions}</div>}</header>
    {jobs?.length ? <section className="ts-panel p-4" aria-label="Processing status"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xs font-medium text-slate-200">Processing status</h2><span className="font-mono-tech text-[10px] text-slate-400">{executionStatus ?? "Status unavailable"}{typeof progress === "number" ? ` · ${progress}%` : " · Progress unavailable"}</span></div><ul className="mt-3 grid gap-2 sm:grid-cols-2">{jobs.map((job) => <li key={job.jobType} className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-black/15 px-3 py-2"><span className="text-[10px] text-slate-400">{job.jobType.replaceAll("_", " ")}</span><span className="font-mono-tech text-[9px] text-slate-300">{job.errorCode ? `${job.executionStatus}: ${job.errorCode}` : `${job.executionStatus}${typeof job.progress === "number" ? ` · ${job.progress}%` : " · Progress unavailable"}`}</span></li>)}</ul></section> : null}
    {children}
    <div className="report-frame-caveat"><ShieldAlert aria-hidden="true"/><p>Model output supports review; it does not establish authenticity. Missing and unavailable fields remain explicit.</p></div>
  </div>;
}
