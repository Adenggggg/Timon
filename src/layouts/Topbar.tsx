import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import {
  Search,
  Bell,
  LogOut,
  Settings as SettingsIcon,
  Menu,
  Sun,
  Moon,
  Mail,
  MessageSquare,
  CheckCircle2,
  CornerDownLeft,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthContext";
import { useTheme } from "@/features/theme/ThemeContext";
import { useWorkspace } from "@/data/WorkspaceContext";
import { Avatar } from "@/components/Avatar";
import { useClickOutside } from "@/lib/useClickOutside";
import { cn } from "@/lib/utils";

interface SearchResult {
  key: string;
  kind: "Task" | "Email" | "Message";
  title: string;
  meta: string;
  to: string;
}

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);

const kindIcon = { Task: CheckCircle2, Email: Mail, Message: MessageSquare };

const iconBtn =
  "relative size-9 shrink-0 flex items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

export default function Topbar({ onMenuClick }: { onMenuClick?: () => void }) {
  const { user, logout } = useAuth();
  const { resolved, setTheme } = useTheme();
  const { emails, messages, projects, markAllEmailsRead, markAllMessagesRead } = useWorkspace();
  const navigate = useNavigate();

  const [menuOpen, setMenuOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  const menuRef = useRef<HTMLDivElement>(null);
  const bellRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useClickOutside(menuRef, useCallback(() => setMenuOpen(false), []), menuOpen);
  useClickOutside(bellRef, useCallback(() => setBellOpen(false), []), bellOpen);
  useClickOutside(searchRef, useCallback(() => setSearchOpen(false), []), searchOpen);

  // ⌘K / Ctrl+K focuses search
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        setSearchOpen(true);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const results = useMemo<SearchResult[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const tasks: SearchResult[] = projects.flatMap((p) =>
      p.tasks
        .filter((t) => t.title.toLowerCase().includes(q) || p.name.toLowerCase().includes(q))
        .map((t) => ({
          key: `t${t.id}`,
          kind: "Task" as const,
          title: t.title,
          meta: `${p.name} · ${t.done ? "Done" : `Due ${t.due}`}`,
          to: "/projects",
        }))
    );
    const mail: SearchResult[] = emails
      .filter((e) => [e.from, e.subject, e.preview].some((s) => s.toLowerCase().includes(q)))
      .map((e) => ({ key: `e${e.id}`, kind: "Email", title: e.subject, meta: e.from, to: `/inbox?open=${e.id}` }));
    const msgs: SearchResult[] = messages
      .filter((m) => [m.from, m.text].some((s) => s.toLowerCase().includes(q)))
      .map((m) => ({ key: `m${m.id}`, kind: "Message", title: m.text, meta: `${m.from} · ${m.channel}`, to: `/messages?open=${m.id}` }));
    return [...tasks, ...mail, ...msgs].slice(0, 8);
  }, [query, projects, emails, messages]);

  function goTo(r: SearchResult) {
    navigate(r.to);
    setQuery("");
    setSearchOpen(false);
    inputRef.current?.blur();
  }

  async function handleLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  const unreadEmails = emails.filter((e) => e.unread);
  const unreadMsgs = messages.filter((m) => m.unread);
  const notifCount = unreadEmails.length + unreadMsgs.length;

  return (
    <header className="h-16 shrink-0 border-b bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/70 flex items-center gap-2 sm:gap-3 px-4 sm:px-6 lg:px-10 relative z-20">
      <button onClick={onMenuClick} className={cn(iconBtn, "lg:hidden -ml-1")} aria-label="Open menu">
        <Menu size={19} />
      </button>

      {/* Search */}
      <div className="relative flex-1 min-w-0 max-w-md" ref={searchRef}>
        <div className="flex items-center gap-2 h-9 rounded-lg border bg-card px-3 shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/15 transition-shadow">
          <Search size={15} className="text-muted-foreground shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
              setSearchOpen(true);
            }}
            onFocus={() => setSearchOpen(true)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIdx((i) => Math.min(i + 1, results.length - 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIdx((i) => Math.max(i - 1, 0));
              } else if (e.key === "Enter" && results[activeIdx]) {
                goTo(results[activeIdx]);
              }
            }}
            placeholder="Search everything…"
            aria-label="Search"
            className="bg-transparent text-sm placeholder:text-muted-foreground/80 outline-none flex-1 min-w-0"
          />
          <kbd className="hidden md:inline-flex items-center gap-0.5 text-[10px] font-medium text-muted-foreground border rounded px-1.5 h-5 bg-muted">
            {isMac ? "⌘K" : "Ctrl K"}
          </kbd>
        </div>

        {searchOpen && query.trim() && (
          <div className="absolute left-0 right-0 mt-2 rounded-xl border bg-popover shadow-lg overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150">
            {results.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted-foreground text-center">No matches for "{query}"</p>
            ) : (
              <ul className="py-1.5 max-h-80 overflow-y-auto scrollbar-thin">
                {results.map((r, i) => {
                  const Icon = kindIcon[r.kind];
                  return (
                    <li key={r.key}>
                      <button
                        onMouseEnter={() => setActiveIdx(i)}
                        onClick={() => goTo(r)}
                        className={cn(
                          "w-full flex items-center gap-3 px-3 py-2 text-left",
                          i === activeIdx ? "bg-accent" : ""
                        )}
                      >
                        <span className="size-7 rounded-md bg-muted text-muted-foreground flex items-center justify-center shrink-0">
                          <Icon size={14} />
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm truncate">{r.title}</span>
                          <span className="block text-xs text-muted-foreground truncate">
                            {r.kind} · {r.meta}
                          </span>
                        </span>
                        {i === activeIdx && <CornerDownLeft size={13} className="text-muted-foreground shrink-0" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="ml-auto flex items-center gap-1 sm:gap-1.5 shrink-0">
        <button
          onClick={() => setTheme(resolved === "dark" ? "light" : "dark")}
          className={iconBtn}
          aria-label={resolved === "dark" ? "Switch to light mode" : "Switch to dark mode"}
          title={resolved === "dark" ? "Light mode" : "Dark mode"}
        >
          {resolved === "dark" ? <Sun size={17} /> : <Moon size={17} />}
        </button>

        {/* Notifications */}
        <div className="relative" ref={bellRef}>
          <button
            onClick={() => setBellOpen((o) => !o)}
            className={iconBtn}
            aria-label={`Notifications${notifCount ? ` (${notifCount} unread)` : ""}`}
            aria-expanded={bellOpen}
          >
            <Bell size={17} />
            {notifCount > 0 && (
              <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-destructive ring-2 ring-background" />
            )}
          </button>

          {bellOpen && (
            <div className="absolute right-0 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-xl border bg-popover shadow-lg overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150">
              <div className="flex items-center justify-between px-4 py-3 border-b">
                <p className="text-sm font-semibold">Notifications</p>
                {notifCount > 0 && (
                  <button
                    onClick={() => {
                      markAllEmailsRead();
                      markAllMessagesRead();
                    }}
                    className="text-xs font-medium text-brand hover:underline"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              {notifCount === 0 ? (
                <p className="px-4 py-8 text-sm text-muted-foreground text-center">You're all caught up.</p>
              ) : (
                <ul className="max-h-80 overflow-y-auto scrollbar-thin py-1">
                  {unreadEmails.map((e) => (
                    <li key={`e${e.id}`}>
                      <button
                        onClick={() => {
                          setBellOpen(false);
                          navigate(`/inbox?open=${e.id}`);
                        }}
                        className="w-full flex items-start gap-3 px-4 py-2.5 hover:bg-accent text-left"
                      >
                        <Avatar name={e.from} className="size-8" />
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm truncate">
                            <span className="font-medium">{e.from}</span>
                            <span className="text-muted-foreground"> emailed you</span>
                          </span>
                          <span className="block text-xs text-muted-foreground truncate">{e.subject}</span>
                        </span>
                        <span className="text-[11px] text-muted-foreground shrink-0">{e.time}</span>
                      </button>
                    </li>
                  ))}
                  {unreadMsgs.map((m) => (
                    <li key={`m${m.id}`}>
                      <button
                        onClick={() => {
                          setBellOpen(false);
                          navigate(`/messages?open=${m.id}`);
                        }}
                        className="w-full flex items-start gap-3 px-4 py-2.5 hover:bg-accent text-left"
                      >
                        <Avatar name={m.from} className="size-8" />
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm truncate">
                            <span className="font-medium">{m.from}</span>
                            <span className="text-muted-foreground"> on {m.channel}</span>
                          </span>
                          <span className="block text-xs text-muted-foreground truncate">{m.text}</span>
                        </span>
                        <span className="text-[11px] text-muted-foreground shrink-0">{m.time}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="w-px h-6 bg-border mx-1 hidden sm:block" />

        {/* User menu */}
        <div className="relative shrink-0" ref={menuRef}>
          <button
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-label="Account menu"
            className="flex items-center gap-2.5 pl-1 sm:pl-2 pr-1 py-1 rounded-lg hover:bg-accent transition-colors"
          >
            <div className="text-right leading-tight hidden sm:block">
              <p className="text-sm font-medium">{user?.name}</p>
              <p className="text-[11px] text-muted-foreground">{user?.role}</p>
            </div>
            <Avatar name={user?.name ?? "?"} solid className="size-8" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 mt-2 w-56 rounded-xl border bg-popover shadow-lg p-1 animate-in fade-in slide-in-from-top-1 duration-150">
              <div className="px-3 py-2.5 border-b mb-1">
                <p className="text-sm font-medium truncate">{user?.name}</p>
                <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
              </div>
              <button
                onClick={() => {
                  setMenuOpen(false);
                  navigate("/settings");
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm hover:bg-accent"
              >
                <SettingsIcon size={15} className="text-muted-foreground" /> Settings
              </button>
              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm text-destructive hover:bg-destructive/10"
              >
                <LogOut size={15} /> Log out
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
