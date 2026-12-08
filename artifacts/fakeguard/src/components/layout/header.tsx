import { Link } from "wouter";
import { Show, UserButton } from "@clerk/react";
import { ArrowRight, Menu, ShieldCheck } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useAuthRole } from "@/hooks/use-auth-role";

export function Header() {
  const { isAdmin } = useAuthRole();
  return (
    <header className="fixed inset-x-3 top-3 z-50 mx-auto max-w-[1380px] rounded-2xl border border-white/[0.09] bg-[#070b13]/80 shadow-[0_14px_60px_rgba(0,0,0,.32)] backdrop-blur-2xl sm:inset-x-6 sm:top-4">
      <div className="flex h-[58px] items-center justify-between px-3 sm:px-5">
        <Link href="/" className="ts-focus-ring flex items-center gap-2.5 rounded-lg"><span className="grid h-9 w-9 place-items-center rounded-xl border border-cyan-200/20 bg-cyan-200/[0.07] text-cyan-100 shadow-[0_0_24px_rgba(6,182,212,.13)]"><ShieldCheck className="h-[18px] w-[18px]" /></span><span><span className="font-display block text-sm font-semibold tracking-wide text-white">TrustShield</span><span className="hidden font-mono-tech text-[8px] tracking-[.18em] text-slate-500 sm:block">TEXT & URL REVIEW</span></span></Link>
        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary navigation">
          <a href="#capabilities" className="ts-focus-ring rounded-lg px-3 py-2 text-xs text-slate-400 transition hover:text-white">Capabilities</a>
          <a href="#method" className="ts-focus-ring rounded-lg px-3 py-2 text-xs text-slate-400 transition hover:text-white">Method</a>
          <Show when="signed-in">
            <Link href="/dashboard" className={`${buttonVariants({ variant: "ghost", size: "sm" })} text-slate-300 hover:text-cyan-100`}>Workspace</Link>
            {isAdmin && <Link href="/admin" className={`${buttonVariants({ variant: "ghost", size: "sm" })} text-slate-300 hover:text-violet-100`}>Operations</Link>}
            <UserButton />
          </Show>
          <Show when="signed-out">
            <Link href="/sign-in" className={`${buttonVariants({ variant: "ghost", size: "sm" })} text-slate-300 hover:text-white`}>Sign in</Link>
            <Link href="/sign-up" className={`${buttonVariants({ size: "sm" })} ml-1 gap-2 rounded-full bg-cyan-300 px-4 text-slate-950 hover:bg-cyan-200`}>Get started <ArrowRight className="h-3.5 w-3.5" /></Link>
          </Show>
        </nav>
        <div className="flex items-center gap-2 md:hidden">
          <Show when="signed-in"><Link href="/dashboard" className={`${buttonVariants({ size: "sm", variant: "ghost" })} px-2 text-xs text-slate-200`}>Workspace</Link><UserButton /></Show>
          <Show when="signed-out"><Link href="/sign-in" className={`${buttonVariants({ size: "sm", variant: "ghost" })} px-2 text-xs text-slate-200`}>Sign in</Link><Link href="/sign-up" className={`${buttonVariants({ size: "sm" })} rounded-full bg-cyan-300 px-3 text-xs text-slate-950`}>Start</Link></Show>
          <Sheet>
            <SheetTrigger asChild><Button variant="ghost" size="icon" aria-label="Open site navigation" className="h-9 w-9 text-slate-300"><Menu className="h-4 w-4" /></Button></SheetTrigger>
            <SheetContent side="right" className="border-white/10 bg-[#080d16] text-slate-100">
              <div className="mt-10 flex flex-col gap-2"><a href="#capabilities" className="rounded-lg px-3 py-3 text-sm text-slate-300">Capabilities</a><a href="#method" className="rounded-lg px-3 py-3 text-sm text-slate-300">Method</a><Show when="signed-in"><Link href="/dashboard" className="rounded-lg px-3 py-3 text-sm text-slate-300">Workspace</Link>{isAdmin && <Link href="/admin" className="rounded-lg px-3 py-3 text-sm text-slate-300">Operations</Link>}</Show><Show when="signed-out"><Link href="/sign-up" className="rounded-lg px-3 py-3 text-sm text-slate-300">Create account</Link></Show></div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
