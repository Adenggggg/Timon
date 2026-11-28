-- Gmail integration.
-- Tokens are only ever written by Edge Functions (service_role). Signed-in users can
-- see *that* they're connected (email, status, last sync) but never the token.

-- ───────── Emails: track where each row came from ─────────
alter table public.emails
  add column source      text not null default 'demo' check (source in ('demo', 'gmail')),
  add column external_id text,   -- Gmail message id
  add column thread_id   text;   -- Gmail thread id (for "Open in Gmail")

-- NULLs are distinct, so demo rows (external_id null) never collide.
alter table public.emails
  add constraint emails_user_source_external_key unique (user_id, source, external_id);

-- ───────── Connected Gmail accounts ─────────
create table public.gmail_accounts (
  user_id            uuid primary key references auth.users (id) on delete cascade,
  email              text not null,
  -- AES-GCM ciphertext; the key lives only in Edge Function secrets (TOKEN_ENCRYPTION_KEY).
  refresh_token_enc  text not null,
  status             text not null default 'active' check (status in ('active', 'needs_reauth')),
  last_synced_at     timestamptz,
  last_error         text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create trigger gmail_accounts_touch_updated_at
  before update on public.gmail_accounts
  for each row execute function public.touch_updated_at();

alter table public.gmail_accounts enable row level security;
create policy "read own gmail connection" on public.gmail_accounts for select to authenticated
  using (user_id = (select auth.uid()));

-- Column-level grant: the token column is not readable from the browser at all.
revoke all on public.gmail_accounts from anon, authenticated;
grant select (user_id, email, status, last_synced_at, last_error, created_at) on public.gmail_accounts to authenticated;

-- ───────── OAuth state (CSRF protection for the connect flow) ─────────
create table public.oauth_states (
  state       text primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  provider    text not null check (provider in ('gmail')),
  return_to   text not null,
  created_at  timestamptz not null default now()
);
alter table public.oauth_states enable row level security; -- no policies: clients get nothing
revoke all on public.oauth_states from anon, authenticated;

-- ───────── Edge Functions run as service_role ─────────
-- (Newer projects don't grant table access by default; see the grant_api_access migration.)
grant usage on schema public to service_role;
grant select, insert, update, delete on public.emails, public.gmail_accounts, public.oauth_states to service_role;
grant select on public.projects to service_role;
grant usage, select on all sequences in schema public to service_role;

-- ───────── Demo reset must not touch real mail ─────────
create or replace function public.reset_demo_data() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  delete from public.messages where user_id = uid;
  delete from public.emails   where user_id = uid and source = 'demo';
  delete from public.projects where user_id = uid; -- cascades to tasks; gmail emails keep project_id = null
  perform public.seed_demo_data(uid);
  -- With Gmail connected, the inbox shows real mail only.
  if exists (select 1 from public.gmail_accounts where user_id = uid) then
    delete from public.emails where user_id = uid and source = 'demo';
  end if;
end $$;

revoke execute on function public.reset_demo_data() from public, anon;
grant execute on function public.reset_demo_data() to authenticated;
