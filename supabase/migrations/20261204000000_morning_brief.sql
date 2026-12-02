-- Background sync + morning brief.
-- Every 15 minutes pg_cron calls the `cron` Edge Function, which syncs Gmail for connected
-- accounts and sends each user's morning brief (from their own Gmail, to themselves) once a day.

-- ───────── Google permission to send the brief ─────────
alter table public.gmail_accounts drop constraint if exists gmail_accounts_scopes_check;
alter table public.gmail_accounts
  add constraint gmail_accounts_scopes_check check (scopes <@ array['gmail', 'calendar', 'send']::text[]);

-- ───────── Per-user settings ─────────
create table public.user_settings (
  user_id          uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  brief_enabled    boolean not null default false,
  brief_time       time not null default '07:30',
  time_zone        text not null default 'UTC',
  last_brief_on    date,          -- local date of the last brief sent (one per day)
  last_brief_error text,
  updated_at       timestamptz not null default now()
);

create trigger user_settings_touch_updated_at
  before update on public.user_settings
  for each row execute function public.touch_updated_at();

alter table public.user_settings enable row level security;
create policy "own settings" on public.user_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- The browser edits only the preferences; delivery bookkeeping is written by the Edge Function.
revoke all on public.user_settings from anon, authenticated;
grant select on public.user_settings to authenticated;
grant insert (user_id, brief_enabled, brief_time, time_zone) on public.user_settings to authenticated;
-- user_id is included because upserts re-set it; the RLS check still pins it to auth.uid().
grant update (user_id, brief_enabled, brief_time, time_zone) on public.user_settings to authenticated;
grant select, insert, update, delete on public.user_settings to service_role;
grant select on public.tasks, public.projects to service_role;

-- ───────── Cron authentication without a shared secret ─────────
-- The scheduler mints a single-use token here and passes it to the Edge Function, which
-- accepts the call only if the token exists and is fresh (then deletes it). Clients can't
-- create tokens, so nobody else can trigger the job. Nothing secret lives in this repo.
create table public.cron_tokens (
  token       uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now()
);
alter table public.cron_tokens enable row level security; -- no policies
revoke all on public.cron_tokens from anon, authenticated;
grant select, insert, delete on public.cron_tokens to service_role;

-- ───────── Scheduler ─────────
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create or replace function public.timon_cron_tick() returns void
language plpgsql security definer set search_path = '' as $$
declare
  t uuid;
begin
  delete from public.cron_tokens where created_at < now() - interval '1 hour';
  insert into public.cron_tokens default values returning token into t;
  perform net.http_post(
    -- Your project's Edge Function URL (public; it's also in the app's bundle).
    url     := 'https://wbvxqpgocgsgieffpfgv.supabase.co/functions/v1/cron',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body    := jsonb_build_object('token', t),
    timeout_milliseconds := 120000
  );
end $$;

revoke execute on function public.timon_cron_tick() from public, anon, authenticated;

-- Re-running this migration must not create a second job.
select cron.unschedule(jobid) from cron.job where jobname = 'timon-every-15-min';
select cron.schedule('timon-every-15-min', '*/15 * * * *', 'select public.timon_cron_tick()');
