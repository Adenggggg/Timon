-- Rough time estimates on tasks, so Timon can suggest what fits before your next meeting.
-- Null means "not estimated" (the planner assumes 30 minutes).
alter table public.tasks
  add column estimate_min int check (estimate_min in (15, 30, 60, 120));

-- Existing table-level grants (authenticated: select/insert/update; service_role: select)
-- already cover the new column.
