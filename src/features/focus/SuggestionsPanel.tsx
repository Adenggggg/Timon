import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Loader2, Mail, Sparkles, X } from "lucide-react";
import { useWorkspace } from "@/data/WorkspaceContext";
import type { TaskSuggestion } from "@/data/model";
import { Button } from "@/components/ui/button";
import { PriorityBadge } from "@/components/PriorityBadge";
import { ProjectTag } from "@/components/ProjectTag";
import { DueChip } from "@/components/DueChip";
import { SectionLabel } from "@/components/PageHeader";
import { cn } from "@/lib/utils";

const VISIBLE = 4;

function SuggestionRow({ s }: { s: TaskSuggestion }) {
  const { projects, acceptSuggestion, dismissSuggestion } = useWorkspace();
  const [accepting, setAccepting] = useState(false);
  const color = projects.find((p) => p.name === s.project)?.color;

  return (
    <li className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center gap-3">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium">{s.title}</p>
        {s.reason && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{s.reason}</p>}
        <div className="flex items-center gap-2 mt-2 flex-wrap">
          <Link
            to={`/inbox?open=${s.emailId}`}
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground max-w-full"
            title={s.subject}
          >
            <Mail size={12} className="shrink-0" />
            <span className="truncate max-w-[16rem]">
              {s.from}
              {s.subject && ` · ${s.subject}`}
            </span>
          </Link>
          {s.project && <ProjectTag name={s.project} color={color} />}
          {s.dueDate && <DueChip due={s.due} />}
          <PriorityBadge priority={s.priority} />
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
        <Button
          size="sm"
          disabled={accepting}
          onClick={async () => {
            setAccepting(true);
            await acceptSuggestion(s.id);
          }}
        >
          {accepting ? <Loader2 className="animate-spin" /> : <Check />} Accept
        </Button>
        <Button size="sm" variant="ghost" onClick={() => dismissSuggestion(s.id)} aria-label={`Dismiss "${s.title}"`}>
          <X /> <span className="hidden sm:inline">Dismiss</span>
        </Button>
      </div>
    </li>
  );
}

/** Tasks Claude proposed from email. Renders nothing when there are none. */
export function SuggestionsPanel() {
  const { suggestions } = useWorkspace();
  const [expanded, setExpanded] = useState(false);
  if (!suggestions.length) return null;

  const shown = expanded ? suggestions : suggestions.slice(0, VISIBLE);
  const hidden = suggestions.length - shown.length;

  return (
    <section aria-labelledby="suggestions-heading">
      <SectionLabel right={<span className="text-xs text-muted-foreground">{suggestions.length} to review</span>}>
        <span id="suggestions-heading" className="inline-flex items-center gap-1.5">
          <Sparkles size={13} className="text-brand" /> Suggested from your inbox
        </span>
      </SectionLabel>
      <div className="rounded-xl border border-brand/25 bg-card shadow-xs overflow-hidden">
        <ul className="divide-y">
          {shown.map((s) => (
            <SuggestionRow key={s.id} s={s} />
          ))}
        </ul>
        {(hidden > 0 || expanded) && suggestions.length > VISIBLE && (
          <button
            onClick={() => setExpanded((e) => !e)}
            className={cn("w-full border-t px-4 py-2.5 text-xs font-medium text-brand hover:bg-accent/40")}
          >
            {expanded ? "Show fewer" : `Show ${hidden} more`}
          </button>
        )}
      </div>
    </section>
  );
}
