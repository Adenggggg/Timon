import { useEffect, useRef, useState, type FormEvent } from "react";
import { Trash2, X } from "lucide-react";
import { useWorkspace } from "@/data/WorkspaceContext";
import type { DueLabel, Priority } from "@/data/model";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { Tabs } from "@/components/Tabs";

export interface TaskDraft {
  id?: number;
  title: string;
  project: string;
  priority: Priority;
  due: DueLabel;
  /** Minutes (15/30/60/120) or null = not estimated */
  estimate: number | null;
}

type EstimateValue = "none" | "15" | "30" | "60" | "120";

const DUE_OPTIONS: { value: DueLabel; label: string }[] = [
  { value: "Today", label: "Today" },
  { value: "Tomorrow", label: "Tomorrow" },
  { value: "Friday", label: "Friday" },
  { value: "This week", label: "This week" },
  { value: "Next week", label: "Next week" },
  { value: "Later", label: "Later" },
];

const selectClass =
  "h-10 w-full rounded-lg border border-input bg-card px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20";

export function TaskDialog({
  draft,
  onClose,
  onSave,
  onDelete,
}: {
  /** null = closed */
  draft: TaskDraft | null;
  onClose: () => void;
  onSave: (d: TaskDraft) => void;
  onDelete: (id: number) => void;
}) {
  const { projects } = useWorkspace();
  const ref = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState<TaskDraft | null>(draft);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (draft) {
      setForm(draft);
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [draft]);

  const isEdit = draft?.id !== undefined;
  const set = <K extends keyof TaskDraft>(k: K, v: TaskDraft[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!form || !form.title.trim()) return;
    onSave({ ...form, title: form.title.trim() });
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="task-dialog-title"
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-2xl border bg-card text-card-foreground shadow-2xl p-0 backdrop:bg-black/40 backdrop:backdrop-blur-[2px] open:animate-in open:fade-in open:zoom-in-95"
    >
      {form && (
        <form onSubmit={submit}>
          <div className="flex items-center justify-between px-6 pt-5">
            <h2 id="task-dialog-title" className="text-base font-semibold">
              {isEdit ? "Edit task" : "New task"}
            </h2>
            <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 -mr-1.5 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
              <X size={16} />
            </button>
          </div>

          <div className="px-6 py-5 space-y-4">
            <div>
              <Label htmlFor="task-title">Title</Label>
              <Input
                id="task-title"
                autoFocus
                required
                value={form.title}
                onChange={(e) => set("title", e.target.value)}
                placeholder="What needs doing?"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="task-project">Project</Label>
                <select id="task-project" value={form.project} onChange={(e) => set("project", e.target.value)} className={selectClass}>
                  {projects.map((p) => (
                    <option key={p.id} value={p.name}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="task-due">Due</Label>
                <select id="task-due" value={form.due} onChange={(e) => set("due", e.target.value as DueLabel)} className={selectClass}>
                  {form.due === "Yesterday" && <option value="Yesterday">Overdue</option>}
                  {DUE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <Label>Priority</Label>
              <Tabs
                label="Priority"
                value={form.priority}
                onChange={(v) => set("priority", v)}
                options={[
                  { value: "high", label: "High" },
                  { value: "medium", label: "Medium" },
                  { value: "low", label: "Low" },
                ]}
              />
            </div>

            <div>
              <Label>Time needed</Label>
              <Tabs<EstimateValue>
                label="Time needed"
                className="flex-wrap"
                value={form.estimate === null ? "none" : (String(form.estimate) as EstimateValue)}
                onChange={(v) => set("estimate", v === "none" ? null : Number(v))}
                options={[
                  { value: "none", label: "Not sure" },
                  { value: "15", label: "15 min" },
                  { value: "30", label: "30 min" },
                  { value: "60", label: "1 h" },
                  { value: "120", label: "2 h+" },
                ]}
              />
              <p className="text-xs text-muted-foreground mt-1.5">Helps Timon suggest what fits before your next meeting.</p>
            </div>
          </div>

          <div className="flex items-center gap-2 px-6 py-4 border-t bg-muted/40 rounded-b-2xl">
            {isEdit && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onDelete(form.id!)}
                className="text-destructive hover:text-destructive hover:bg-destructive/10 -ml-2"
              >
                <Trash2 /> Delete
              </Button>
            )}
            <div className="ml-auto flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={!form.title.trim()}>
                {isEdit ? "Save changes" : "Add task"}
              </Button>
            </div>
          </div>
        </form>
      )}
    </dialog>
  );
}
