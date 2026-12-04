import { useState, type ReactNode } from "react";
import { CalendarDays, ExternalLink, Loader2, Users, Video, AlertTriangle } from "lucide-react";
import { useWorkspace } from "@/data/WorkspaceContext";
import type { CalendarEvent } from "@/data/model";
import { Button } from "@/components/ui/button";
import { ProjectTag } from "@/components/ProjectTag";
import { SectionLabel } from "@/components/PageHeader";
import { useToast } from "@/components/Toast";
import { cn } from "@/lib/utils";
import { dayStart, eventsBetween, formatDuration, formatTime, matchProject, nowState, startsIn } from "@/lib/schedule";
import type { CalendarState } from "./useCalendar";
import { estimateLabel, minutesOf, type PlanItem, type PlanTask } from "@/lib/plan";

const panel = "rounded-xl border bg-card shadow-xs";
/** Show the "Join" button from this many minutes before start. */
const JOIN_WINDOW_MIN = 10;

/** One-line status for the Focus header, e.g. "Free until 2:00 PM" or "In “Standup” until 3:00 PM". */
export function NowLine({ state, now }: { state: CalendarState; now: Date }) {
  if (state.kind !== "ok") return null;
  const s = nowState(state.events, now);
  let text: string;
  if (s.current) text = `In “${s.current.title}” until ${formatTime(s.current.end)}`;
  else if (s.next) text = `Free until ${formatTime(s.next.start)} (${formatDuration(s.freeMinutes)}), then “${s.next.title}”`;
  else text = "No more meetings today";
  return (
    <span className="flex items-center gap-1.5 mt-1 text-xs">
      <CalendarDays size={13} className="text-brand shrink-0" />
      <span className="truncate">{text}</span>
    </span>
  );
}

function EventRow({ e, now, state }: { e: CalendarEvent; now: Date; state: ReturnType<typeof nowState> }) {
  const { projects, emails } = useWorkspace();
  const start = new Date(e.start).getTime();
  const end = new Date(e.end).getTime();
  const past = end <= now.getTime();
  const isCurrent = state.current?.id === e.id;
  // Show the countdown even mid-meeting: "Design review ends 10:20, signing in 45 min".
  const isNext = state.next?.id === e.id;
  const joinable = e.meetingUrl && !past && start - now.getTime() <= JOIN_WINDOW_MIN * 60_000;
  const project = matchProject(e, projects, emails);
  const color = projects.find((p) => p.name === project)?.color;

  return (
    <li
      className={cn(
        "relative flex gap-3 px-3 py-2.5 rounded-lg",
        isCurrent && "bg-brand-soft",
        past && "opacity-50",
        e.declined && "opacity-50"
      )}
    >
      {isCurrent && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-brand" />}
      <div className="w-[4.25rem] shrink-0 text-xs text-muted-foreground tabular pt-0.5 leading-tight">
        <div className={cn(isCurrent && "text-brand font-medium")}>{formatTime(e.start)}</div>
        <div>{formatTime(e.end)}</div>
      </div>
      <div className="flex-1 min-w-0">
        <p className={cn("text-sm font-medium truncate", e.declined && "line-through")} title={e.title}>
          {e.title}
        </p>
        <div className="flex items-center gap-x-2 gap-y-1 mt-1 flex-wrap text-xs text-muted-foreground">
          {isCurrent && <span className="font-medium text-brand">Now</span>}
          {isNext && <span className="font-medium text-foreground">{startsIn(e.start, now)}</span>}
          {e.attendees.length > 0 && (
            <span className="inline-flex items-center gap-1" title={e.attendees.map((a) => a.name ?? a.email).join(", ")}>
              <Users size={11} /> {e.attendees.length}
            </span>
          )}
          {project && <ProjectTag name={project} color={color} />}
          {e.declined && <span>Declined</span>}
        </div>
      </div>
      <div className="shrink-0 self-center">
        {joinable ? (
          <Button size="sm" asChild className="h-7 px-2.5 text-xs">
            <a href={e.meetingUrl!} target="_blank" rel="noopener noreferrer">
              <Video /> Join
            </a>
          </Button>
        ) : (
          e.htmlLink && (
            <a
              href={e.htmlLink}
              target="_blank"
              rel="noopener noreferrer"
              className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent inline-flex"
              aria-label={`Open “${e.title}” in Google Calendar`}
            >
              <ExternalLink size={13} />
            </a>
          )
        )}
      </div>
    </li>
  );
}

/** "Today" card on Focus: your meetings, what's happening now, and free time. */
export function TodaySchedule({
  state,
  now,
  plan = [],
}: {
  state: CalendarState;
  now: Date;
  /** Suggested tasks for today's free time (from useNowPlan). */
  plan?: PlanItem<PlanTask>[];
}) {
  const { connectGmail } = useWorkspace();
  const toast = useToast();
  const [connecting, setConnecting] = useState(false);

  async function connect() {
    setConnecting(true);
    try {
      await connectGmail(); // navigates to Google's consent screen
    } catch (e) {
      toast({ message: `Couldn't start Google sign-in: ${e instanceof Error ? e.message : "network error"}` });
      setConnecting(false);
    }
  }

  const cta = (text: string, label: string) => (
    <div className="text-sm">
      <p className="text-muted-foreground">{text}</p>
      <Button size="sm" variant="outline" className="mt-3" onClick={connect} disabled={connecting}>
        {connecting ? <Loader2 className="animate-spin" /> : <CalendarDays />} {label}
      </Button>
    </div>
  );

  let body: ReactNode;
  if (state.kind === "not_connected") body = cta("Connect Google to see today's meetings and free time here.", "Connect Google");
  else if (state.kind === "not_granted") body = cta("Give Timon read-only access to your calendar to see your day here.", "Add Calendar");
  else if (state.kind === "needs_reauth") body = cta("Google access expired. Reconnect to see your calendar.", "Reconnect");
  else if (state.kind === "loading")
    body = (
      <div className="space-y-2" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-10 rounded-lg bg-muted animate-pulse" />
        ))}
      </div>
    );
  else if (state.kind === "api_disabled" || state.kind === "error")
    body = (
      <p className="text-sm text-muted-foreground flex items-start gap-2">
        <AlertTriangle size={14} className="text-amber-600 dark:text-amber-300 shrink-0 mt-0.5" />
        {state.kind === "api_disabled"
          ? "Turn on the Google Calendar API in your Google Cloud project (APIs & Services → Library), then reload."
          : `Couldn't load your calendar: ${state.message}`}
      </p>
    );
  else {
    const today = eventsBetween(state.events, dayStart(now), dayStart(now, 1));
    const tomorrow = eventsBetween(state.events, dayStart(now, 1), dayStart(now, 2));
    const allDay = today.filter((e) => e.allDay);
    const timed = today.filter((e) => !e.allDay);
    const s = nowState(today, now);
    const firstTomorrow = tomorrow.find((e) => !e.allDay && !e.declined);

    body = (
      <>
        <p className="text-sm mb-3">
          {s.current ? (
            <>
              In a meeting until <span className="font-medium">{formatTime(s.current.end)}</span>
            </>
          ) : s.next ? (
            <>
              Free until <span className="font-medium">{formatTime(s.next.start)}</span>
              <span className="text-muted-foreground"> · {formatDuration(s.freeMinutes)}</span>
            </>
          ) : (
            <span className="text-muted-foreground">{timed.length ? "No more meetings today." : "No meetings today."}</span>
          )}
        </p>
        {allDay.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-2">
            {allDay.map((e) => (
              <span key={e.id} className="text-[11px] px-2 py-0.5 rounded-md bg-muted text-muted-foreground truncate max-w-full">
                {e.title}
              </span>
            ))}
          </div>
        )}
        {timed.length > 0 && (
          <ul className="-mx-3 space-y-0.5">
            {timed.map((e) => (
              <EventRow key={e.id} e={e} now={now} state={s} />
            ))}
          </ul>
        )}
        {plan.length > 0 && (
          <div className="mt-3 pt-3 border-t" aria-label="Suggested plan">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Suggested plan</p>
            <ol className="space-y-1.5">
              {plan.map((p) => (
                <li key={`${p.task.id}-${p.start}`} className="flex items-baseline gap-3 text-sm">
                  <span className="w-[4.25rem] shrink-0 text-xs text-muted-foreground tabular">{formatTime(new Date(p.start))}</span>
                  <span className="flex-1 min-w-0 truncate" title={p.task.title}>
                    {p.task.title}
                  </span>
                  <span className="text-xs text-muted-foreground shrink-0">{estimateLabel(minutesOf(p.task))}</span>
                </li>
              ))}
            </ol>
          </div>
        )}
        <p className="text-xs text-muted-foreground mt-3 pt-3 border-t">
          {firstTomorrow ? (
            <>
              Tomorrow starts {formatTime(firstTomorrow.start)} · <span className="text-foreground">{firstTomorrow.title}</span>
            </>
          ) : (
            "Nothing on the calendar tomorrow."
          )}
        </p>
      </>
    );
  }

  return (
    <section className={cn(panel, "p-5")} aria-labelledby="today-heading">
      <SectionLabel>
        <span id="today-heading">Today</span>
      </SectionLabel>
      {body}
    </section>
  );
}
