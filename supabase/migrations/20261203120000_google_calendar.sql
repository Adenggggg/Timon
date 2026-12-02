-- Google Calendar (read-only). Events are fetched live from Google by the `gmail` Edge
-- Function and never stored; we only record which Google permissions were granted.

alter table public.gmail_accounts
  add column scopes text[] not null default '{gmail}'
  check (scopes <@ array['gmail', 'calendar']::text[]);

-- Existing connections were made before Calendar was requested, so they stay {gmail}
-- until the user reconnects. The browser may read which permissions exist (not tokens).
grant select (scopes) on public.gmail_accounts to authenticated;
