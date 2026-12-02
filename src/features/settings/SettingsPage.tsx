import { useState, type ReactNode } from "react";
import { LogOut, Loader2, RotateCcw, Sun, Moon, Monitor, MessageSquare, Hash } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/features/auth/AuthContext";
import { useWorkspace } from "@/data/WorkspaceContext";
import { useToast } from "@/components/Toast";
import { useTheme, type Theme } from "@/features/theme/ThemeContext";
import { Avatar } from "@/components/Avatar";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { GmailConnection } from "./GmailConnection";
import { MorningBrief } from "./MorningBrief";

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="grid md:grid-cols-[14rem_minmax(0,1fr)] gap-3 md:gap-8 py-7 border-b last:border-b-0">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        {description && <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{description}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

const themes: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

const comingSoon = [
  { name: "Slack", detail: "DMs and mentions", icon: Hash, tone: "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300" },
  { name: "SMS", detail: "Text messages", icon: MessageSquare, tone: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" },
];

export default function SettingsPage() {
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { resetDemoData } = useWorkspace();
  const toast = useToast();
  const [resetting, setResetting] = useState(false);
  const navigate = useNavigate();

  async function handleLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="max-w-4xl mx-auto">
      <PageHeader title="Settings" description="Manage your account, appearance and connected sources." />

      <div className="rounded-xl border bg-card shadow-xs px-5 sm:px-7">
        <Section title="Profile" description="How you appear in Timon.">
          <div className="flex items-center gap-4">
            <Avatar name={user?.name ?? "?"} solid className="size-14 text-base" />
            <div className="min-w-0">
              <p className="font-medium truncate">{user?.name}</p>
              <p className="text-sm text-muted-foreground truncate">{user?.email}</p>
              <span className="inline-block mt-1.5 text-[11px] font-medium px-2 py-0.5 rounded-full bg-brand-soft text-brand">
                {user?.role}
              </span>
            </div>
          </div>
        </Section>

        <Section title="Appearance" description="Pick a theme, or follow your device setting.">
          <div className="grid grid-cols-3 gap-2 sm:gap-3 max-w-md">
            {themes.map((t) => (
              <button
                key={t.value}
                onClick={() => setTheme(t.value)}
                aria-pressed={theme === t.value}
                className={cn(
                  "flex flex-col items-center gap-2 rounded-xl border p-3 sm:p-4 text-sm transition-all",
                  theme === t.value
                    ? "border-brand ring-[3px] ring-brand/15 text-foreground"
                    : "text-muted-foreground hover:border-ring/40 hover:text-foreground"
                )}
              >
                <t.icon size={18} />
                {t.label}
              </button>
            ))}
          </div>
        </Section>

        <Section title="Connected sources" description="Timon reads these to figure out what you should work on next.">
          <ul className="divide-y rounded-xl border">
            <GmailConnection />
            {comingSoon.map((s) => (
              <li key={s.name} className="flex items-center gap-3 px-4 py-3">
                <span className={cn("size-9 rounded-lg flex items-center justify-center shrink-0", s.tone)}>
                  <s.icon size={17} />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">{s.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{s.detail}</p>
                </div>
                <Button variant="outline" size="sm" disabled title="Integrations are coming soon">
                  Coming soon
                </Button>
              </li>
            ))}
          </ul>
        </Section>

        <Section title="Morning brief" description="A short email each morning so you start the day knowing what matters.">
          <MorningBrief />
        </Section>

        <Section title="Demo data" description="Your workspace is saved to your account. Resetting restores the sample tasks and messages (and sample emails if Gmail isn't connected). Real Gmail mail is never touched.">
          <Button
            variant="outline"
            disabled={resetting}
            onClick={async () => {
              if (!window.confirm("Reset tasks and messages to the demo data? Your task changes will be lost. Synced Gmail mail is kept.")) return;
              setResetting(true);
              try {
                await resetDemoData();
                toast({ message: "Demo data restored" });
              } catch (e) {
                toast({ message: `Reset failed: ${e instanceof Error ? e.message : "network error"}` });
              } finally {
                setResetting(false);
              }
            }}
          >
            {resetting ? <Loader2 className="animate-spin" /> : <RotateCcw />} Reset demo data
          </Button>
        </Section>

        <Section title="Session" description="Sign out of Timon on this device.">
          <Button variant="outline" onClick={handleLogout} className="text-destructive hover:text-destructive hover:bg-destructive/10 border-destructive/30">
            <LogOut /> Log out
          </Button>
        </Section>
      </div>
    </div>
  );
}
