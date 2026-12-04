-- Real projects: remove the sample projects (keep Personal), allow more colors,
-- seed new accounts with just Personal, and retire "Reset demo data" (it would wipe real projects).

-- 1. Remove the sample projects. Their tasks are deleted with them (ON DELETE CASCADE);
--    emails/messages linked to them simply lose the project link (ON DELETE SET NULL).
delete from public.projects where name in ('Nova Contract', 'Engineering', 'Finance');

-- 2. Eight project colors instead of four.
alter table public.projects drop constraint if exists projects_color_check;
alter table public.projects
  add constraint projects_color_check
  check (color in ('coral', 'blue', 'amber', 'teal', 'violet', 'rose', 'emerald', 'slate'));

-- 3. New accounts start with a single Personal project (plus sample email/messages until
--    real sources are connected). Same signature, so the signup trigger keeps working.
create or replace function public.seed_demo_data(uid uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  personal bigint;
  d date := current_date;
begin
  insert into public.projects (user_id, name, color) values (uid, 'Personal', 'teal') returning id into personal;

  insert into public.tasks (user_id, project_id, title, priority, due_date) values
    (uid, personal, 'Call mom back', 'medium', d),
    (uid, personal, 'Plan lunch with Marcus', 'low', d + 7);

  insert into public.emails (user_id, from_name, address, subject, preview, body, unread, priority, received_at) values
    (uid, 'Marcus Webb', 'marcus.webb@mail.com', 'Lunch next week?', 'Been a while! Free Tuesday or Wednesday?',
     E'Hey!\n\nBeen a while! Free Tuesday or Wednesday?\n\n— Marcus', true, 'low', now() - interval '1 day');

  insert into public.messages (user_id, from_name, channel, text, unread, received_at) values
    (uid, 'Mom', 'SMS', 'Call me when you get a sec', true, now() - interval '3 hours');
end $$;

revoke execute on function public.seed_demo_data(uuid) from public, anon, authenticated;

-- 4. Retire the demo reset.
drop function if exists public.reset_demo_data();
