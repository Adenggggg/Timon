-- Grant the Data API's signed-in role access to Timon's tables.
--
-- Newer Supabase projects no longer auto-grant table privileges to the API roles
-- for tables created in `public`, which made every request fail with
-- "permission denied for table projects". Grants decide *whether* a role may touch
-- a table at all; the row-level security policies from the init migration still
-- decide *which rows* (only the caller's own).
--
-- Only `authenticated` is granted. Logged-out (`anon`) clients get no table access.

grant usage on schema public to authenticated;

grant select, insert, update, delete
  on public.projects, public.tasks, public.emails, public.messages
  to authenticated;

-- Identity columns are backed by sequences; inserts need to be able to use them.
grant usage, select on all sequences in schema public to authenticated;

-- Belt and braces in case a project's defaults did grant anon access.
revoke all on public.projects, public.tasks, public.emails, public.messages from anon;
