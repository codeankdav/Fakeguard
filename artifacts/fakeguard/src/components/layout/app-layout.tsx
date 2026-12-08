import { createContext, useContext, useEffect, useRef, useState, type RefObject } from "react";
import { Link, useLocation } from "wouter";
import { useAuth, useClerk, useUser } from "@clerk/react";
import { Activity, ChevronLeft, ChevronRight, FileSearch, LayoutDashboard, LogOut, Menu, ShieldCheck, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useAuthRole } from "@/hooks/use-auth-role";
import { AmbientEnvironment } from "@/components/cinematic/ambient-environment";

const WorkspaceScrollContext = createContext<RefObject<HTMLElement | null> | null>(null);

export function useWorkspaceScrollContainer() {
  return useContext(WorkspaceScrollContext);
}

const items = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/analyze", label: "New investigation", icon: FileSearch },
];

export function AppLayout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const { signOut } = useClerk();
  const { user } = useUser();
  const { isSignedIn } = useAuth();
  const { isAdmin, status: roleStatus } = useAuthRole();
  const isInvestigation = location === "/analyze";
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const scrollContainerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: "auto" });
  }, [location]);

  const nav = (mobile = false) => (
    <nav aria-label="Workspace navigation" className="space-y-1">
      {items.map(({ href, label, icon: Icon }) => {
        const active = location === href;
        return (
          <Link key={href} href={href}
              aria-current={active ? "page" : undefined}
              onClick={() => mobile && setMobileOpen(false)}
              className={`group flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm transition-colors ts-focus-ring ${active ? "bg-cyan-400/10 text-cyan-200 ring-1 ring-inset ring-cyan-300/20" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"}`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? "text-cyan-300" : "text-slate-500 group-hover:text-slate-300"}`} />
              <span className={collapsed && !mobile ? "sr-only" : ""}>{label}</span>
          </Link>
        );
      })}
      {isAdmin && (
        <Link href="/admin" aria-current={location === "/admin" ? "page" : undefined} onClick={() => mobile && setMobileOpen(false)} className={`group flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm transition-colors ts-focus-ring ${location === "/admin" ? "bg-violet-400/10 text-violet-200 ring-1 ring-inset ring-violet-300/20" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"}`}>
            <Activity className="h-4 w-4 shrink-0 text-violet-300" />
            <span className={collapsed && !mobile ? "sr-only" : ""}>Operations</span>
        </Link>
      )}
    </nav>
  );

  const identity = (
    <div className="flex min-w-0 items-center gap-3">
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-cyan-400/20 bg-cyan-300/10 text-cyan-200">
        {user?.imageUrl ? <img src={user.imageUrl} alt="" className="h-full w-full rounded-full object-cover" /> : <UserRound className="h-4 w-4" />}
      </div>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-slate-100">{user?.fullName || "TrustShield user"}</p>
        <p className="truncate text-xs text-slate-500">{roleStatus === "authenticated" && isAdmin ? "Administrator" : user?.primaryEmailAddress?.emailAddress || "Signed in"}</p>
      </div>
    </div>
  );

  return (
    <WorkspaceScrollContext.Provider value={scrollContainerRef}>
    <div className={`ts-workspace text-slate-100 ${collapsed ? "workspace-sidebar-collapsed" : ""}`}>
      <AmbientEnvironment />
      <aside className={`workspace-chrome workspace-sidebar fixed inset-y-0 left-0 z-50 hidden h-[100dvh] shrink-0 flex-col border-r border-white/[0.07] bg-[#070b13]/90 backdrop-blur-xl transition-[width] duration-200 md:flex ${collapsed ? "w-[76px]" : "w-[252px]"}`}>
        <Link href="/" className={`flex h-[76px] items-center gap-3 border-b border-white/[0.07] px-5 ts-focus-ring ${collapsed ? "justify-center px-2" : ""}`}>
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-cyan-300/30 bg-cyan-300/10 text-cyan-200 shadow-[0_0_24px_rgba(6,182,212,.14)]"><ShieldCheck className="h-5 w-5" /></span>
            {!collapsed && <span><span className="block font-display text-sm font-semibold tracking-wide">TrustShield</span><span className="font-mono-tech block text-[9px] tracking-[.18em] text-slate-500">INTELLIGENCE</span></span>}
        </Link>
        <div className="px-3 pt-7"><p className={`ts-kicker mb-3 px-3 ${collapsed ? "sr-only" : ""}`}>Workspace</p>{nav()}</div>
        <div className="mt-auto border-t border-white/[0.07] p-3">
          {isSignedIn && <div className={`mb-3 px-2 ${collapsed ? "sr-only" : ""}`}>{identity}</div>}
          <Button variant="ghost" onClick={() => signOut({ redirectUrl: import.meta.env.BASE_URL.replace(/\/$/, "") || "/" })} className={`w-full justify-start gap-3 rounded-xl text-slate-400 hover:bg-white/[0.05] hover:text-slate-100 ${collapsed ? "justify-center px-0" : "px-3"}`} aria-label="Sign out">
            <LogOut className="h-4 w-4" />{!collapsed && "Sign out"}
          </Button>
          <Button variant="ghost" onClick={() => setCollapsed((value) => !value)} className="mt-1 w-full justify-start gap-3 rounded-xl px-3 text-slate-500 hover:bg-white/[0.05] hover:text-slate-100" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}{!collapsed && <span className="text-xs">Collapse navigation</span>}
          </Button>
        </div>
      </aside>

      <div className="workspace-content flex min-w-0 flex-col">
        <header className="workspace-chrome relative z-40 flex h-[68px] shrink-0 items-center justify-between border-b border-white/[0.07] bg-[#070b13]/95 px-4 backdrop-blur-xl md:px-8">
          <div className="flex items-center gap-3">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild><Button variant="outline" size="icon" className="border-white/10 bg-white/[0.03] md:hidden" aria-label="Open workspace navigation"><Menu className="h-4 w-4" /></Button></SheetTrigger>
              <SheetContent side="left" className="w-[290px] border-white/10 bg-[#080d16] p-4 text-slate-100">
                <div className="mb-8 flex items-center gap-3"><ShieldCheck className="h-5 w-5 text-cyan-300" /><span className="font-display font-semibold">TrustShield</span></div>
                {nav(true)}
                <div className="mt-8 border-t border-white/10 pt-5">{identity}</div>
                <Button variant="ghost" onClick={() => signOut({ redirectUrl: "/" })} className="mt-4 w-full justify-start gap-3 text-slate-400"><LogOut className="h-4 w-4" />Sign out</Button>
              </SheetContent>
            </Sheet>
            {isInvestigation ? <h1 className="workspace-investigation-title">Bring the signal into focus.</h1> : <div><p className="font-mono-tech text-[10px] uppercase tracking-[.18em] text-slate-500">Private intelligence workspace</p><p className="hidden text-xs text-slate-300 sm:block">Evidence in context. Uncertainty in view.</p></div>}
          </div>
          <div className="flex items-center gap-3"><span className="hidden items-center gap-2 rounded-full border border-emerald-400/15 bg-emerald-400/[0.06] px-3 py-1.5 text-[11px] text-emerald-200 sm:inline-flex"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300" />{import.meta.env.PROD ? "Protected workspace" : "Development workspace"}</span><div className="hidden md:block">{identity}</div></div>
        </header>
        <main ref={scrollContainerRef} className={`workspace-scroll w-full min-h-0 flex-1 ${isInvestigation ? "workspace-scroll-compact" : ""}`}><div className="mx-auto w-full max-w-[1440px] px-4 py-7 md:px-8 md:py-10 xl:px-12">{children}</div></main>
      </div>
    </div>
    </WorkspaceScrollContext.Provider>
  );
}
