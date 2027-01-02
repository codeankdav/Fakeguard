import { useState, type FormEvent } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@clerk/react";
import { useQueryClient } from "@tanstack/react-query";
import { useAnalyzeArticle } from "@workspace/api-client-react";
import { ArrowUpRight, FileText, Link2, Image, Mic, Video, LoaderCircle, LockKeyhole, ShieldCheck } from "lucide-react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";

const previews = ([[Image, "Image"], [Mic, "Audio"], [Video, "Video"]] as const).map(([icon, label], index) => ({ icon, label, note: ["Visual provenance", "Voice integrity", "Frame continuity"][index], code: ["IMG / 02", "AUD / 03", "VID / 04"][index], availability: "Coming Soon" }));
function readableAnalysisError(error: any): string {
  const payload = error?.data ?? error?.response?.data;
  if (payload?.code === "HOMEPAGE_NOT_ARTICLE") return "This link opens a homepage. Open a specific article and paste its full URL here, or choose Paste text to assess a passage.";
  if (payload?.code === "HTTP_ERROR" && /HTTP (401|403)/.test(String(payload?.error))) return "The publisher denied automated access to this article. Open it in your browser and paste the text you are allowed to access using Paste text.";
  if (payload?.code === "HTTP_ERROR") return "The publisher returned an error while TrustShield was retrieving this page. You can retry later or open the article and use Paste text for the passage you want assessed.";
  if (payload?.code === "INSUFFICIENT_ARTICLE_CONTENT") return "TrustShield could not find enough readable content on this page. Try a specific article or use Paste text.";
  if (payload?.code === "UNSUPPORTED_CONTENT_TYPE") return "This link does not return a readable HTML or text page. Open it and use Paste text for the content you want assessed.";
  if (payload?.code === "PAYWALL_OR_CONSENT") return "This page requires sign-in, consent, or a subscription. Open it yourself and use Paste text for content you are allowed to access.";
  if (payload?.error) return payload.error;
  return "The request could not be completed. Check the URL and try an individual article page.";
}

export default function Analyze() {
  const [, setLocation] = useLocation();
  const { userId } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const reduce = useReducedMotion();
  const [mode, setMode] = useState<"url" | "text">("url");
  const [url, setUrl] = useState("");
  const [content, setContent] = useState("");
  const [title, setTitle] = useState("");
  const [submissionError, setSubmissionError] = useState<string | null>(null);
  const analyze = useAnalyzeArticle({ mutation: {
    onSuccess: (record) => {
      void queryClient.invalidateQueries({ queryKey: ["v1-articles", userId ?? "guest"] });
      setLocation(`/articles/${record.id}`);
    },
    onError: (error: any) => {
      const message = readableAnalysisError(error);
      setSubmissionError(message);
      toast({ title: (error?.data ?? error?.response?.data)?.code === "HOMEPAGE_NOT_ARTICLE" ? "Use an individual article link" : "Analysis unavailable", description: message, variant: (error?.data ?? error?.response?.data)?.code === "HOMEPAGE_NOT_ARTICLE" ? "default" : "destructive" });
    },
  } });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (analyze.isPending) return;
    setSubmissionError(null);
    if (mode === "url" && /^\/(?:home|index(?:\.[a-z]+)?)?\/*$/i.test(new URL(url).pathname)) {
      toast({ title: "Use an individual article link", description: "This link opens a homepage. Open a specific article and paste its full URL here, or choose Paste text to assess a passage." });
      return;
    }
    analyze.mutate({ data: { title: title.trim() || undefined, ...(mode === "url" ? { url: url.trim() } : { content: content.trim() }) } });
  };

  return <div className="studio-page">
        <form onSubmit={submit} className="studio-form" aria-busy={analyze.isPending}>
          <div className="studio-form-head"><div><span className="studio-index">INTAKE / 01</span><h2>Choose a source channel</h2></div><span className="studio-secure"><LockKeyhole/> PRIVATE</span></div>
          <p className="studio-assessment-note">Submit a public claim or article. TrustShield checks extracted claims against retrieved evidence when verification is available. URL investigations focus on the central claim.</p>
          <div className="studio-mode-switch" role="group" aria-label="Input type">
            <button type="button" aria-pressed={mode === "url"} onClick={() => { setMode("url"); setSubmissionError(null); }}>{mode === "url" && <motion.i layoutId="studio-mode-highlight" className="studio-mode-highlight" transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 }} />}<Link2/><span>Public URL</span><small>Retrieve article</small></button>
            <button type="button" aria-pressed={mode === "text"} onClick={() => { setMode("text"); setSubmissionError(null); }}>{mode === "text" && <motion.i layoutId="studio-mode-highlight" className="studio-mode-highlight" transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 34 }} />}<FileText/><span>Paste text</span><small>50–12,000 characters</small></button>
          </div>
          <details className="studio-reference">
            <summary>Reference label <span>Optional</span></summary>
            <label className="studio-field"><span className="sr-only">Reference label (optional)</span><Input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={300} placeholder="Give this investigation a name" /></label>
          </details>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={mode} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={reduce ? undefined : { opacity: 0, y: -5 }} transition={{ duration: reduce ? 0 : .18 }}>
              {mode === "url" ? <label className="studio-field"><span>Article address</span><Input type="url" required value={url} onChange={(event) => { setUrl(event.target.value); setSubmissionError(null); }} maxLength={2048} placeholder="https://publication.com/story" aria-describedby="article-url-help" /><small id="article-url-help">Open a specific story and paste its full URL. Publication homepages and section pages cannot be assessed.</small></label> : <label className="studio-field"><span>Source text <b><motion.span key={content.length} initial={reduce ? false : { opacity: .55, y: 2 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reduce ? 0 : .12 }}>{content.length.toLocaleString()}</motion.span> <i>/ 12,000</i></b></span><Textarea required minLength={50} maxLength={12000} value={content} onChange={(event) => { setContent(event.target.value); setSubmissionError(null); }} className="studio-textarea" placeholder="Paste the article or claim you want to examine…" /></label>}
            </motion.div>
          </AnimatePresence>
          <div className="studio-privacy"><ShieldCheck/><p>Submitted text may be stored in your investigation history and sent to the configured inference provider. Do not submit sensitive personal data.</p></div>
          {submissionError && <p role="alert" className="rounded-xl border border-rose-400/30 bg-rose-950/30 p-4 text-sm text-rose-100">{submissionError}</p>}
          <div className="studio-submit-row"><Button type="submit" disabled={analyze.isPending} onPointerMove={(event) => { if (reduce) return; const rect = event.currentTarget.getBoundingClientRect(); event.currentTarget.style.setProperty("--mag-x", `${(event.clientX - rect.left - rect.width / 2) * .07}px`); event.currentTarget.style.setProperty("--mag-y", `${(event.clientY - rect.top - rect.height / 2) * .07}px`); }} onPointerLeave={(event) => { event.currentTarget.style.setProperty("--mag-x", "0px"); event.currentTarget.style.setProperty("--mag-y", "0px"); }} className="studio-submit">{analyze.isPending ? <><LoaderCircle className="h-4 w-4 animate-spin motion-reduce:animate-none"/>Submitting {mode === "url" ? "URL" : "text"} assessment…</> : <>{mode === "url" ? "Assess URL source" : "Assess submitted text"}<ArrowUpRight className="h-4 w-4"/></>}</Button><span aria-live="polite">{analyze.isPending ? "Retrieving and evaluating evidence…" : "EVIDENCE REVIEW · NO PROBABILITY SCORE"}</span></div>
        </form>
        <div className="studio-capabilities"><div className="studio-capability-heading"><span className="studio-index">ADDITIONAL MODALITIES</span><span>NOT ACTIVE IN V1</span></div><div className="studio-capability-list">{previews.map(({ icon: Icon, label, note, code, availability }) => <button key={label} type="button" disabled aria-label={`${label} analysis, ${availability}`} className="studio-capability"><span className="studio-capability-icon"><Icon/></span><span className="studio-capability-text"><b>{label}</b><small>{note} · {availability}</small></span><span className="studio-capability-code">{code}<i>{availability}</i></span></button>)}</div></div>
  </div>;
}
