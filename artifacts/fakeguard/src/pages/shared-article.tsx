import { Link } from "wouter";
import { ShieldCheck } from "lucide-react";

export default function SharedArticle() {
  return <main className="flex min-h-screen items-center justify-center bg-[#070b13] px-5 text-slate-100"><section className="max-w-md rounded-2xl border border-white/10 bg-white/[.03] p-8 text-center"><ShieldCheck className="mx-auto h-8 w-8 text-cyan-200"/><p className="mt-5 text-xs uppercase tracking-[.18em] text-slate-500">TrustShield · V1</p><h1 className="mt-3 text-2xl font-semibold">Public sharing is disabled</h1><p className="mt-3 text-sm leading-6 text-slate-400">Investigation reports are private to their account. Sign in to access your own saved reports.</p><Link href="/" className="mt-6 inline-flex rounded-lg border border-cyan-200/20 px-4 py-2 text-sm text-cyan-100 hover:bg-cyan-200/5">Return to TrustShield</Link></section></main>;
}
