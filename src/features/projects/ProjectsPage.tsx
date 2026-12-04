import { useState, type FormEvent } from "react";
import { Plus, ChevronDown, Flame, MoreHorizontal, Pencil, Trash2, FolderOpen } from "lucide-react";
import { useWorkspace } from "@/data/WorkspaceContext";
import { colorMap, isDueSoon, PROJECT_COLORS, type Project } from "@/data/model";
import { toISODate } from "@/lib/dates";
import { byUrgency } from "@/features/focus/useFocusPlan";
import { cn } from "@/lib/utils";
import { plural } from "@/lib/format";
import { PageHeader } from "@/components/PageHeader";
import { PriorityBadge } from "@/components/PriorityBadge";
import { TaskCheck } from "@/components/TaskCheck";
import { DueChip } from "@/components/DueChip";
import { EstimateChip } from "@/components/EstimateChip";
import { Tabs } from "@/components/Tabs";
import { Button } from "@/components/ui/button";
import { useTaskActions } from "@/features/tasks/TaskActionsContext";
import { TaskMenu } from "@/features/tasks/TaskMenu";
import { Menu } from "@/components/Menu";
import { EmptyState } from "@/components/PageHeader";
import { useToast } from "@/components/Toast";
import { ProjectDialog, type ProjectDraft } from "./ProjectDialog";

function ProjectCard({
  project,
  onEdit,
  onDelete,
}: {
  project: Project;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { addTask } = useWorkspace();
  const actions = useTaskActions();
  const [showDone, setShowDone] = useState(false);
  const [draft, setDraft] = useState("");
  const c = colorMap[project.color];

  const open = project.tasks.filter((t) => !t.done).sort(byUrgency);
  const done = project.tasks.filter((t) => t.done);
  const pct = project.tasks.length ? Math.round((done.length / project.tasks.length) * 100) : 0;

  function submit(e: FormEvent) {
    e.preventDefault();
    const title = draft.trim();
    if (!title) return;
    addTask({ title, project: project.name });
    setDraft("");
  }

  const rows = [...open, ...(showDone ? done : [])];

  return (
    <section className="rounded-xl border bg-card shadow-xs flex flex-col overflow-hidden">
      <header className="p-5 pb-4">
        <div className="flex items-center gap-3">
          <span className={cn("size-9 rounded-lg flex items-center justify-center font-semibold text-sm border", c.bg, c.text, c.border)}>
            {project.name[0]}
          </span>
          <div className="flex-1 min-w-0">
            <h2 className="font-semibold truncate">{project.name}</h2>
            <p className="text-xs text-muted-foreground">
              {open.length ? `${plural(open.length, "open task")}` : "All done"}
            </p>
          </div>
          {isDueSoon(project, toISODate(new Date())) && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300">
              <Flame size={11} /> Due soon
            </span>
          )}
          <Menu
            label={`Actions for project ${project.name}`}
            entries={[
              { type: "item", label: "Edit name & color", icon: Pencil, onSelect: onEdit },
              { type: "separator" },
              { type: "item", label: "Delete project", icon: Trash2, danger: true, onSelect: onDelete },
            ]}
            trigger={(props) => (
              <button
                type="button"
                {...props}
                className="size-8 -mr-1.5 flex items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <MoreHorizontal size={16} />
              </button>
            )}
          />
        </div>
        <div className="flex items-center gap-3 mt-4">
          <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
            <div className={cn("h-full rounded-full transition-[width] duration-500", c.bar)} style={{ width: `${pct}%` }} />
          </div>
          <span className="text-xs text-muted-foreground tabular w-9 text-right">{pct}%</span>
        </div>
      </header>

      <ul className="border-t divide-y flex-1">
        {rows.map((t) => (
          <li key={t.id} className="group flex items-center gap-3 pl-5 pr-2 py-2.5 hover:bg-accent/40 transition-colors">
            <TaskCheck done={t.done} onToggle={() => actions.toggle(t)} label={t.title} />
            <button
              onClick={() => actions.edit(t, project.name)}
              title="Edit task"
              className={cn(
                "flex-1 min-w-0 text-left text-sm truncate hover:underline underline-offset-2 decoration-muted-foreground/40",
                t.done && "line-through text-muted-foreground"
              )}
            >
              {t.title}
            </button>
            <DueChip due={t.due} done={t.done} className="hidden sm:inline-flex" />
            {!t.done && <EstimateChip minutes={t.estimate} className="hidden sm:inline-flex" />}
            {!t.done && <PriorityBadge priority={t.priority} />}
            <TaskMenu task={t} project={project.name} />
          </li>
        ))}
        {rows.length === 0 && <li className="px-5 py-6 text-sm text-muted-foreground text-center">No open tasks.</li>}
      </ul>

      <footer className="border-t">
        {done.length > 0 && (
          <button
            onClick={() => setShowDone((s) => !s)}
            className="w-full flex items-center gap-1.5 px-5 py-2.5 text-xs text-muted-foreground hover:text-foreground border-b"
            aria-expanded={showDone}
          >
            <ChevronDown size={13} className={cn("transition-transform", !showDone && "-rotate-90")} />
            {showDone ? "Hide" : "Show"} {done.length} completed
          </button>
        )}
        <form onSubmit={submit} className="flex items-center gap-2 px-5 py-2.5">
          <Plus size={15} className="text-muted-foreground shrink-0" />
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Add a task…"
            aria-label={`Add a task to ${project.name}`}
            className="flex-1 min-w-0 bg-transparent text-sm outline-none py-1 placeholder:text-muted-foreground/70"
          />
          {draft.trim() && (
            <button type="submit" className="text-xs font-medium text-brand hover:underline shrink-0">
              Add
            </button>
          )}
        </form>
      </footer>
    </section>
  );
}

type Filter = "all" | "soon";

export default function ProjectsPage() {
  const { projects, addProject, updateProject, deleteProject } = useWorkspace();
  const actions = useTaskActions();
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>("all");
  const [projectDraft, setProjectDraft] = useState<ProjectDraft | null>(null);

  async function saveProject(d: ProjectDraft) {
    if (d.id === undefined) {
      await addProject(d.name, d.color);
      toast({ message: `Created “${d.name}”` });
    } else {
      await updateProject(d.id, { name: d.name, color: d.color });
    }
    setProjectDraft(null);
  }

  async function removeProject(p: Project) {
    if (projects.length <= 1) {
      toast({ message: "Keep at least one project. Create another before deleting this one." });
      return;
    }
    const n = p.tasks.length;
    const what = n ? ` and its ${plural(n, "task")}` : "";
    if (!window.confirm(`Delete “${p.name}”${what}? This can't be undone.`)) return;
    try {
      await deleteProject(p.id);
      toast({ message: `Deleted “${p.name}”` });
    } catch (e) {
      toast({ message: `Couldn't delete: ${e instanceof Error ? e.message : "network error"}` });
    }
  }

  // Suggest a color the user hasn't used yet.
  const used = new Set(projects.map((p) => p.color));
  const nextColor = PROJECT_COLORS.find((c) => !used.has(c)) ?? "blue";

  const all = projects.flatMap((p) => p.tasks);
  const openCount = all.filter((t) => !t.done).length;
  const today = toISODate(new Date());
  const soonCount = projects.filter((p) => isDueSoon(p, today)).length;
  const visible = projects.filter((p) => filter === "all" || isDueSoon(p, today));

  return (
    <div className="max-w-6xl mx-auto">
      <PageHeader
        title="Projects"
        description={`${plural(projects.length, "project")} · ${plural(openCount, "open task")}`}
        actions={
          <>
          <Tabs
            label="Filter projects"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "All" },
              { value: "soon", label: "Due soon", count: soonCount },
            ]}
          />
          <Button size="sm" variant="outline" onClick={() => actions.create()}>
            <Plus /> New task
          </Button>
          <Button size="sm" onClick={() => setProjectDraft({ name: "", color: nextColor })}>
            <FolderOpen /> New project
          </Button>
          </>
        }
      />
      {visible.length === 0 ? (
        <div className="rounded-xl border bg-card shadow-xs">
          <EmptyState
            icon={<FolderOpen size={20} />}
            title={filter === "soon" ? "Nothing due soon" : "No projects yet"}
            description={filter === "soon" ? "No project has open tasks due in the next 2 days." : "Create a project to group your tasks."}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 lg:gap-5 items-start">
          {visible.map((p) => (
            <ProjectCard
              key={p.id}
              project={p}
              onEdit={() => setProjectDraft({ id: p.id, name: p.name, color: p.color })}
              onDelete={() => removeProject(p)}
            />
          ))}
        </div>
      )}
      <ProjectDialog draft={projectDraft} onClose={() => setProjectDraft(null)} onSave={saveProject} />
    </div>
  );
}
