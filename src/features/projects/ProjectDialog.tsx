import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Loader2, X } from "lucide-react";
import { colorMap, PROJECT_COLORS, type ProjectColor } from "@/data/model";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface ProjectDraft {
  id?: number;
  name: string;
  color: ProjectColor;
}

const COLOR_NAMES: Record<ProjectColor, string> = {
  coral: "Coral",
  amber: "Amber",
  emerald: "Emerald",
  teal: "Teal",
  blue: "Blue",
  violet: "Violet",
  rose: "Rose",
  slate: "Slate",
};

/** Create or edit a project (name + color). `draft === null` means closed. */
export function ProjectDialog({
  draft,
  onClose,
  onSave,
}: {
  draft: ProjectDraft | null;
  onClose: () => void;
  /** Rejects with a readable message (e.g. duplicate name), shown inline. */
  onSave: (d: ProjectDraft) => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState<ProjectDraft | null>(draft);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (draft) {
      setForm(draft);
      setError(null);
      setSaving(false);
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [draft]);

  const isEdit = draft?.id !== undefined;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!form || !form.name.trim()) return;
    setSaving(true);
    setError(null);
    try {
      await onSave({ ...form, name: form.name.trim() });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the project.");
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="project-dialog-title"
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl border bg-card text-card-foreground shadow-2xl p-0 backdrop:bg-black/40 backdrop:backdrop-blur-[2px] open:animate-in open:fade-in open:zoom-in-95"
    >
      {form && (
        <form onSubmit={submit}>
          <div className="flex items-center justify-between px-6 pt-5">
            <h2 id="project-dialog-title" className="text-base font-semibold">
              {isEdit ? "Edit project" : "New project"}
            </h2>
            <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 -mr-1.5 rounded-md text-muted-foreground hover:bg-accent hover:text-foreground">
              <X size={16} />
            </button>
          </div>

          <div className="px-6 py-5 space-y-4">
            <div>
              <Label htmlFor="project-name">Name</Label>
              <Input
                id="project-name"
                autoFocus
                required
                maxLength={80}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Thesis, Freelance, Home"
              />
            </div>
            <div>
              <Label>Color</Label>
              <div role="radiogroup" aria-label="Project color" className="flex flex-wrap gap-2">
                {PROJECT_COLORS.map((c) => {
                  const selected = form.color === c;
                  return (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={COLOR_NAMES[c]}
                      title={COLOR_NAMES[c]}
                      onClick={() => setForm({ ...form, color: c })}
                      className={cn(
                        "size-8 rounded-full flex items-center justify-center text-white transition-all",
                        "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
                        colorMap[c].dot,
                        selected ? "ring-2 ring-offset-2 ring-offset-card ring-foreground/60" : "opacity-80 hover:opacity-100"
                      )}
                    >
                      {selected && <Check size={15} strokeWidth={3} />}
                    </button>
                  );
                })}
              </div>
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">
                {error}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2 px-6 py-4 border-t bg-muted/40 rounded-b-2xl">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!form.name.trim() || saving}>
              {saving && <Loader2 className="animate-spin" />}
              {isEdit ? "Save changes" : "Create project"}
            </Button>
          </div>
        </form>
      )}
    </dialog>
  );
}
