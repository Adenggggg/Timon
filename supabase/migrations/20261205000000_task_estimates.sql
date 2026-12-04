alter table public.tasks
  add column estimate_min int check (estimate_min in (15, 30, 60, 120));
