import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Mail,
  MessageSquare,
  Compass,
  Check,
  ChevronRight,
  ChevronDown,
  PartyPopper,
  ArrowUpRight,
  Plus,
  Pencil,
  AlarmClock,
  CalendarClock,
  CalendarArrowUp,
} from "lucide-react";
import { useFocusPlan, type FocusTask } from "./useFocusPlan";
import { useWorkspace } from "@/data/WorkspaceContext";
import { colorMap } from "@/data/model";
import { useAuth } from "@/features/auth/AuthContext";
import { greeting, longDate, plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { PriorityBadge } from "@/components/PriorityBadge";
import { ProjectTag } from "@/components/ProjectTag";
import { TaskCheck } from "@/components/TaskCheck";
import { DueChip } from "@/components/DueChip";
import { ProgressRing } from "@/components/ProgressRing";
import { Avatar } from "@/components/Avatar";
import { PageHeader, SectionLabel } from "@/components/PageHeader";
import { Menu } from "@/components/Menu";
import { useTaskActions } from "@/features/tasks/TaskActionsContext";
import { TaskMenu } from "@/features/tasks/TaskMenu";
import { useCalendar } from "@/features/calendar/useCalendar";
import { NowLine, TodaySchedule } from "@/features/calendar/TodaySchedule";
import { EstimateChip } from "@/components/EstimateChip";
import { useNowPlan } from "./useNowPlan";
import { FitLine } from "./FitLine";

const panel = "rounded-xl border bg-card shadow-xs";

function TaskRow({ task, index }: { task: FocusTask; index?: number }) {
  const actions = useTaskActions();
  return (
    <div
      className={cn(
        "group flex items-center gap-3.5 pl-4 pr-2 py-3.5 transition-colors hover:bg-accent/40",
        task.done && "opacity-60"
      )}
    >
      <TaskCheck done={task.done} onToggle={() => actions.toggle(task)} label={task.title} />
      {index !== undefined && (
        <span className="hidden sm:block text-xs font-medium text-muted-foreground/60 w-5 tabular">
          {String(index).padStart(2, "0")}
        </span>
      )}
      <div className="flex-1 min-w-0">
        <button
          onClick={() => actions.edit(task, task.project)}
          className={cn(
            "block max-w-full text-left text-sm font-medium truncate hover:underline underline-offset-2 decoration-muted-foreground/40",
            task.done && "line-through text-muted-foreground"
          )}
          title="Edit task"
        >
          {task.title}
        </button>
        <div className="flex items-center gap-2 mt-1 flex-wrap">
          <ProjectTag name={task.project} color={task.color} />
          <DueChip due={task.due} done={task.done} />
          {!task.done && <EstimateChip minutes={task.estimate} />}
        </div>
      </div>
      {!task.done && <PriorityBadge priority={task.priority} className="hidden sm:inline-flex" />}
      <TaskMenu task={task} project={task.project} />
    </div>
  );
}

export default function FocusPage() {
  const { user } = useAuth();
  const { emails, messages, projects } = useWorkspace();
  const actions = useTaskActions();
  const calendar = useCalendar();
  const { open, done } = useFocusPlan();
  const [showDone, setShowDone] = useState(false);

  // Up next = the most urgent task that fits before your next meeting (see useNowPlan).
  const nowPlan = useNowPlan(open, calendar.state, calendar.now);
  const next = nowPlan.pick?.task;
  const queue = open.filter((t) => t.id !== next?.id);
  const soon = queue.slice(0, 3);
  const later = queue.slice(3);

  const total = open.length + done.length;
  const percentDone = total ? Math.round((done.length / total) * 100) : 0;
  const firstName = user?.name?.split(" ")[0] ?? "there";

  const dueToday = open.filter((t) => t.due === "Today" || t.due === "Yesterday");
  const highToday = dueToday.filter((t) => t.priority === "high").length;

  const unreadEmails = emails.filter((e) => e.unread);
  const unreadMsgs = messages.filter((m) => m.unread);

  // Context for the "up next" task: unread mail/messages tied to the same project.
  const related = next
    ? [
        ...emails
          .filter((e) => e.project === next.project)
          .map((e) => ({ key: `e${e.id}`, who: e.from, text: e.subject, to: `/inbox?open=${e.id}`, icon: Mail })),
        ...messages
          .filter((m) => m.project === next.project)
          .map((m) => ({ key: `m${m.id}`, who: m.from, text: m.text, to: `/messages?open=${m.id}`, icon: MessageSquare })),
      ].slice(0, 2)
    : [];

  const waiting = [
    ...unreadEmails
      .filter((e) => e.priority !== "low")
      .map((e) => ({ key: `e${e.id}`, who: e.from, text: e.subject, time: e.time, to: `/inbox?open=${e.id}`, kind: "Email" })),
    ...unreadMsgs.map((m) => ({ key: `m${m.id}`, who: m.from, text: m.text, time: m.time, to: `/messages?open=${m.id}`, kind: m.channel })),
  ].slice(0, 4);

  const summary =
    dueToday.length === 0
      ? "Nothing urgent on deck — a good day to get ahead."
      : `${plural(dueToday.length, "thing")} due today${highToday ? `, ${highToday} high priority` : ""}. Start at the top.`;

  return (
    <div className="max-w-7xl mx-auto">
      <PageHeader
        eyebrow={longDate()}
        title={`${greeting()}, ${firstName}`}
        description={
          <>
            {summary}
            <NowLine state={calendar.state} now={calendar.now} />
          </>
        }
        actions={
          <Button onClick={() => actions.create()}>
            <Plus /> New task
            <kbd className="hidden sm:inline text-[10px] font-medium opacity-60 border border-current/30 rounded px-1 ml-1">N</kbd>
          </Button>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_20rem] gap-6 lg:gap-8">
        {/* Main column */}
        <div className="space-y-8 min-w-0">
          {next ? (
            <section
              className="relative overflow-hidden rounded-2xl border bg-card shadow-sm"
              aria-labelledby="up-next"
            >
              <div className="absolute inset-x-0 top-0 h-1 bg-linear-to-r from-brand via-brand/60 to-transparent" />
              <div className="p-5 sm:p-6">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand mb-3">
                  <Compass size={14} /> <span id="up-next">Up next</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-semibold tracking-tight leading-snug">{next.title}</h2>
                <div className="flex items-center gap-2.5 mt-3 flex-wrap">
                  <ProjectTag name={next.project} color={next.color} />
                  <DueChip due={next.due} />
                  <PriorityBadge priority={next.priority} />
                  <EstimateChip minutes={next.estimate} />
                </div>

                <FitLine task={next} plan={nowPlan} />

                {related.length > 0 && (
                  <div className="mt-5 rounded-xl bg-muted/60 border border-border/60 divide-y divide-border/60">
                    {related.map((r) => (
                      <Link
                        key={r.key}
                        to={r.to}
                        className="flex items-center gap-3 px-3.5 py-2.5 text-sm hover:bg-accent/60 first:rounded-t-xl last:rounded-b-xl transition-colors"
                      >
                        <r.icon size={14} className="text-muted-foreground shrink-0" />
                        <span className="font-medium shrink-0">{r.who}</span>
                        <span className="text-muted-foreground truncate flex-1">{r.text}</span>
                        <ArrowUpRight size={14} className="text-muted-foreground shrink-0" />
                      </Link>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 mt-5">
                  <Button onClick={() => actions.toggle(next)}>
                    <Check /> Mark as done
                  </Button>
                  <Menu
                    label="Snooze task"
                    entries={[
                      { type: "label", label: "Snooze until" },
                      { type: "item", label: "Tomorrow", icon: AlarmClock, onSelect: () => actions.snooze(next, "Tomorrow") },
                      { type: "item", label: "Later this week", icon: CalendarClock, onSelect: () => actions.snooze(next, "This week") },
                      { type: "item", label: "Next week", icon: CalendarArrowUp, onSelect: () => actions.snooze(next, "Next week") },
                    ]}
                    trigger={(props) => (
                      <Button variant="outline" {...props} aria-label={undefined}>
                        <AlarmClock /> Snooze
                      </Button>
                    )}
                  />
                  <Button variant="ghost" size="icon" onClick={() => actions.edit(next, next.project)} aria-label="Edit task">
                    <Pencil />
                  </Button>
                  <Button variant="ghost" asChild className="sm:ml-auto">
                    <Link to="/projects">
                      Open project <ChevronRight />
                    </Link>
                  </Button>
                </div>
              </div>
            </section>
          ) : (
            <section className={cn(panel, "p-10 text-center")}>
              <div className="size-12 rounded-full bg-brand-soft text-brand flex items-center justify-center mx-auto mb-4">
                <PartyPopper size={22} />
              </div>
              <h2 className="text-lg font-semibold">You're all clear</h2>
              <p className="text-sm text-muted-foreground mt-1">Every task is done. Enjoy the calm, or plan what's next.</p>
              <Button variant="outline" className="mt-5" onClick={() => actions.create()}>
                <Plus /> Add a task
              </Button>
            </section>
          )}

          {soon.length > 0 && (
            <section>
              <SectionLabel right={<span className="text-xs text-muted-foreground">{soon.length} queued</span>}>
                Then these
              </SectionLabel>
              <div className={cn(panel, "divide-y overflow-hidden")}>
                {soon.map((t, i) => (
                  <TaskRow key={t.id} task={t} index={i + 2} />
                ))}
              </div>
            </section>
          )}

          {later.length > 0 && (
            <section>
              <SectionLabel>Later</SectionLabel>
              <div className={cn(panel, "divide-y overflow-hidden")}>
                {later.map((t, i) => (
                  <TaskRow key={t.id} task={t} index={i + 2 + soon.length} />
                ))}
              </div>
            </section>
          )}

          {done.length > 0 && (
            <section>
              <button
                onClick={() => setShowDone((s) => !s)}
                className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground mb-3"
                aria-expanded={showDone}
              >
                <ChevronDown size={14} className={cn("transition-transform", !showDone && "-rotate-90")} />
                Completed · {done.length}
              </button>
              {showDone && (
                <div className={cn(panel, "divide-y overflow-hidden animate-in fade-in duration-200")}>
                  {done.map((t) => (
                    <TaskRow key={t.id} task={t} />
                  ))}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Right rail */}
        <aside className="space-y-4 min-w-0">
          <TodaySchedule state={calendar.state} now={calendar.now} plan={nowPlan.plan} />

          <div className={cn(panel, "p-5 flex items-center gap-5")}>
            <ProgressRing value={percentDone} />
            <div className="min-w-0">
              <p className="text-sm font-semibold">Overall progress</p>
              <p className="text-xs text-muted-foreground mt-1">
                {done.length} of {plural(total, "task")} done
              </p>
              <p className="text-xs text-muted-foreground">{plural(dueToday.length, "task")} left today</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Link to="/inbox" className={cn(panel, "p-4 group hover:border-ring/40 transition-colors")}>
              <div className="flex items-center justify-between">
                <span className="size-8 rounded-lg bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300 flex items-center justify-center">
                  <Mail size={16} />
                </span>
                <ArrowUpRight size={14} className="text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
              </div>
              <p className="text-2xl font-semibold mt-3 tabular">{unreadEmails.length}</p>
              <p className="text-xs text-muted-foreground">Unread email</p>
            </Link>
            <Link to="/messages" className={cn(panel, "p-4 group hover:border-ring/40 transition-colors")}>
              <div className="flex items-center justify-between">
                <span className="size-8 rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 flex items-center justify-center">
                  <MessageSquare size={16} />
                </span>
                <ArrowUpRight size={14} className="text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
              </div>
              <p className="text-2xl font-semibold mt-3 tabular">{unreadMsgs.length}</p>
              <p className="text-xs text-muted-foreground">Unread messages</p>
            </Link>
          </div>

          <div className={cn(panel, "p-5")}>
            <SectionLabel>Waiting on you</SectionLabel>
            {waiting.length === 0 ? (
              <p className="text-sm text-muted-foreground">No one's waiting. Nice.</p>
            ) : (
              <ul className="-mx-2 space-y-0.5">
                {waiting.map((w) => (
                  <li key={w.key}>
                    <Link to={w.to} className="flex items-start gap-3 rounded-lg px-2 py-2 hover:bg-accent/60 transition-colors">
                      <Avatar name={w.who} className="size-8" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-medium truncate">{w.who}</p>
                          <span className="text-[11px] text-muted-foreground shrink-0">{w.time}</span>
                        </div>
                        <p className="text-xs text-muted-foreground truncate">{w.text}</p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className={cn(panel, "p-5")}>
            <SectionLabel
              right={
                <Link to="/projects" className="text-xs font-medium text-brand hover:underline">
                  View all
                </Link>
              }
            >
              By project
            </SectionLabel>
            <ul className="space-y-3.5">
              {projects.map((p) => {
                const doneN = p.tasks.filter((t) => t.done).length;
                const pct = p.tasks.length ? (doneN / p.tasks.length) * 100 : 0;
                return (
                  <li key={p.id}>
                    <div className="flex items-center gap-2 text-sm mb-1.5">
                      <span className={cn("size-2 rounded-full shrink-0", colorMap[p.color].dot)} />
                      <span className="flex-1 truncate">{p.name}</span>
                      <span className="text-xs text-muted-foreground tabular">
                        {doneN}/{p.tasks.length}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                      <div
                        className={cn("h-full rounded-full transition-[width] duration-500", colorMap[p.color].bar)}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
