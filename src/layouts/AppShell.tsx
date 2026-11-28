import { useState, useEffect } from "react";
import { Outlet, NavLink, useLocation } from "react-router-dom";
import { Compass, Inbox, MessageSquare, FolderKanban, Settings as SettingsIcon, X } from "lucide-react";
import NavItem from "./NavItem";
import Topbar from "./Topbar";
import { Logo } from "@/components/Logo";
import { useWorkspace } from "@/data/WorkspaceContext";
import { cn } from "@/lib/utils";

export default function AppShell() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const location = useLocation();
  const { emails, messages, projects } = useWorkspace();

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMobileNavOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileNavOpen]);

  const unreadEmail = emails.filter((e) => e.unread).length;
  const unreadMsg = messages.filter((m) => m.unread).length;
  const allTasks = projects.flatMap((p) => p.tasks);
  const openTasks = allTasks.filter((t) => !t.done).length;
  const todayTasks = allTasks.filter((t) => t.due === "Today");
  const todayDone = todayTasks.filter((t) => t.done).length;
  const todayPct = todayTasks.length ? Math.round((todayDone / todayTasks.length) * 100) : 0;

  const sidebarContent = (
    <>
      <div className="flex items-center justify-between px-1 mb-7">
        <Logo />
        <button
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden size-8 flex items-center justify-center rounded-lg hover:bg-accent text-muted-foreground"
          aria-label="Close menu"
        >
          <X size={17} />
        </button>
      </div>

      <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
        Workspace
      </p>
      <nav className="flex flex-col gap-0.5">
        <NavItem icon={Compass} label="Focus" to="/" />
        <NavItem icon={Inbox} label="Inbox" to="/inbox" count={unreadEmail} />
        <NavItem icon={MessageSquare} label="Messages" to="/messages" count={unreadMsg} />
        <NavItem icon={FolderKanban} label="Projects" to="/projects" count={openTasks} />
      </nav>

      <div className="flex-1" />

      <div className="rounded-xl border bg-background/60 p-3.5 mb-3">
        <div className="flex items-center justify-between text-xs mb-2">
          <span className="font-medium">Today</span>
          <span className="text-muted-foreground tabular">
            {todayDone}/{todayTasks.length} done
          </span>
        </div>
        <div className="h-1.5 rounded-full bg-muted overflow-hidden">
          <div
            className="h-full rounded-full bg-brand transition-[width] duration-500"
            style={{ width: `${todayPct}%` }}
          />
        </div>
      </div>

      <NavLink
        to="/settings"
        className={({ isActive }) =>
          cn(
            "w-full flex items-center gap-3 px-3 h-9 rounded-lg text-sm font-medium transition-colors",
            isActive ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"
          )
        }
      >
        <SettingsIcon size={17} />
        <span>Settings</span>
      </NavLink>
    </>
  );

  return (
    <div className="h-dvh w-full bg-background flex overflow-hidden">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex w-60 shrink-0 border-r bg-sidebar px-4 py-5 flex-col overflow-y-auto scrollbar-thin">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      <div
        className={cn(
          "lg:hidden fixed inset-0 bg-black/40 backdrop-blur-[2px] z-30 transition-opacity",
          mobileNavOpen ? "opacity-100" : "opacity-0 pointer-events-none"
        )}
        onClick={() => setMobileNavOpen(false)}
        aria-hidden="true"
      />
      <aside
        className={cn(
          "lg:hidden fixed inset-y-0 left-0 w-72 max-w-[85vw] bg-sidebar border-r px-4 py-5 flex flex-col z-40 shadow-xl",
          "transform transition-transform duration-200 ease-out overflow-y-auto",
          mobileNavOpen ? "translate-x-0" : "-translate-x-full"
        )}
        aria-hidden={!mobileNavOpen}
      >
        {sidebarContent}
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <Topbar onMenuClick={() => setMobileNavOpen(true)} />
        <main className="flex-1 overflow-y-auto scrollbar-thin">
          <div key={location.pathname} className="px-4 py-6 sm:px-6 lg:px-10 lg:py-8 animate-in fade-in duration-300">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
