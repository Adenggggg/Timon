-- Timon is a private, single-owner app: block new accounts at the database level.
--
-- Existing accounts keep working (logging in doesn't insert into auth.users).
-- Any *new* auth user, whether via the app, the public Auth API, anonymous sign-in, or the
-- dashboard's "Add user", is rejected unless its email is on the allowlist below.
--
-- To let someone in later (SQL editor):
--   insert into public.signup_allowlist (email) values ('friend@example.com');

create table public.signup_allowlist (
  email     text primary key check (email = lower(email)),
  added_at  timestamptz not null default now()
);
alter table public.signup_allowlist enable row level security; -- no policies
revoke all on public.signup_allowlist from anon, authenticated;

create function public.enforce_signup_allowlist() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is null
     or not exists (select 1 from public.signup_allowlist a where a.email = lower(new.email)) then
    raise exception 'Sign-ups are closed: Timon is a private workspace.' using errcode = '42501';
  end if;
  return new;
end $$;

revoke execute on function public.enforce_signup_allowlist() from public, anon, authenticated;

create trigger enforce_signup_allowlist
  before insert on auth.users
  for each row execute function public.enforce_signup_allowlist();
