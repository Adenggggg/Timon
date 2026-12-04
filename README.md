# Timon

**Timon** (Filipino, /tee-MON/) — *helm* or *rudder*: the part of a boat that steers it and keeps it on course.

Timon is a personal command center that pulls together your email, messages, and projects, and helps you figure out what you should actually be working on — like a rudder keeping you steered toward what matters, instead of drifting from inbox to inbox.

## Stack

- [Vite](https://vite.dev/) + React 19
- [React Router](https://reactrouter.com/) v7
- [Tailwind CSS](https://tailwindcss.com/) v4
- [shadcn/ui](https://ui.shadcn.com/) (manually scaffolded for Tailwind v4 compatibility)
- TypeScript (strict mode)
- [Supabase](https://supabase.com/) — auth + Postgres, with row-level security

## Getting started

### 1. Create a Supabase project

1. Create a free project at [supabase.com](https://supabase.com/dashboard).
2. Open **SQL Editor** and run **every file in [`supabase/migrations/`](supabase/migrations/), in filename order** (paste each one and click Run).
   If you see "permission denied for table …", a later migration hasn't been run yet.
   (With the Supabase CLI you can instead run `supabase link` then `supabase db push`.)
3. Under **Authentication → URL Configuration**, set the **Site URL** to `http://localhost:5173` (and add your production URL later) so email confirmation links come back to the app.
4. Optional, for local development: under **Authentication → Sign In / Providers → Email**, turn off **Confirm email** so you can sign up and log in immediately.

### 2. Configure and run

```bash
cp .env.example .env.local   # then paste your project URL and publishable key
npm install
npm run dev
```

Find the URL and key under **Project Settings → API**. Use the publishable (or legacy *anon*) key — it's
safe in the browser because row-level security limits every query to the signed-in user's own rows.
**Never** put the `service_role` / secret key in `.env.local`.

New accounts start with a Personal project and a little sample email and messages (until Gmail/Slack are connected).

## Private by design

Timon is a single-owner app. Anyone can open the site, but only the owner can log in:

- **No sign-up in the app.** `/register` redirects to the login page.
- **Database lock** (`20261130000000_private_signups.sql`): any new auth user is rejected unless their email is in
  `public.signup_allowlist`. This also blocks direct calls to the Supabase Auth API. To let someone in, run in the SQL editor:
  `insert into public.signup_allowlist (email) values ('friend@example.com');`
- **Supabase setting:** Authentication → Sign In / Providers → turn off *Allow new users to sign up*.
- **Row-level security** means every account only ever sees its own rows, and the Gmail connection is limited to the
  Google test users you list.

## Gmail integration

Timon reads your inbox with **read-only** Gmail access (`gmail.readonly`). It never sends, deletes or changes mail.
OAuth runs in two Supabase Edge Functions, so the Google client secret never reaches the browser:

| Function | Called by | Does |
|---|---|---|
| `gmail` | the app (signed-in user) | `connect` (returns Google's consent URL), `sync`, `disconnect` |
| `gmail-callback` | Google's redirect | swaps the code for tokens, stores the refresh token **encrypted** (AES-GCM), runs the first sync |

Sync pulls the last 30 days of inbox mail (Promotions and Social skipped, max 50 per run), downloads only new
messages, and marks mail read in Timon once it's read in Gmail. It runs on connect, on **Sync**, and automatically
when you open the app if the last sync is over 5 minutes old.

### 1. Google Cloud setup

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project (e.g. "Timon").
2. **APIs & Services → Library** → search **Gmail API** → **Enable**.
3. **Google Auth Platform** (formerly "OAuth consent screen"):
   - **Branding**: app name `Timon`, your support email.
   - **Audience**: *External*, leave it in **Testing**, and add your Gmail address under **Test users**.
   - **Data access**: add the scope `https://www.googleapis.com/auth/gmail.readonly`.
4. **Clients → Create client → Web application**, with this **Authorized redirect URI**:
   `https://<project-ref>.supabase.co/functions/v1/gmail-callback`
5. Copy the **Client ID** and **Client secret** into Supabase → **Edge Functions → Secrets** as
   `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

> While the Google app is in *Testing*, Google expires its refresh tokens after 7 days; Timon then shows
> **Reconnect** (one click). Publishing an app that uses a restricted Gmail scope requires Google's verification
> and security assessment, which isn't worth it for personal use.

### 2. Database + functions

Run `supabase/migrations/20261128000200_gmail.sql` in the SQL Editor (like the earlier migrations), then:

```bash
npx supabase@2.65.5 login
npx supabase@2.65.5 link --project-ref <project-ref>
# A random 32-byte key that encrypts refresh tokens. Set it once; changing it later forces a reconnect.
npx supabase@2.65.5 secrets set TOKEN_ENCRYPTION_KEY=$(node -e "console.log(require('crypto').randomBytes(32).toString('base64'))")
# Where Google's redirect may send you back to (comma-separated; first is the default).
npx supabase@2.65.5 secrets set ALLOWED_ORIGINS=http://localhost:5173
npx supabase@2.65.5 functions deploy gmail gmail-callback --use-api
```

`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are provided to Edge Functions automatically. Add your production
URL to `ALLOWED_ORIGINS` when you deploy the app.

Then open **Settings → Connected sources → Gmail → Connect**.

## Google Calendar

Focus shows **Today**: your meetings in a timeline, what's happening now (with a **Join** link shortly before a
video call), how long you're free, tomorrow's first meeting, and meetings matched to your projects (by project name
in the title, or an attendee who has emailed you about that project). Access is read-only
(`calendar.events.readonly`), and events are fetched live through the `gmail` Edge Function (`action: "events"`);
they are never stored in the database.

Setup: in Google Cloud, enable the **Google Calendar API** and add the scope
`https://www.googleapis.com/auth/calendar.events.readonly` under **Google Auth Platform → Data access**. Run
`supabase/migrations/20261203120000_google_calendar.sql`, deploy the functions, then use **Settings → Gmail →
Add Calendar** (or **Add Calendar** on Focus) to grant access. If you untick Calendar on Google's screen, Gmail still
connects.

## Background sync and morning brief

Every 15 minutes `pg_cron` calls the `cron` Edge Function, which syncs Gmail for connected accounts (even with Timon
closed) and sends any morning briefs that are due. The call is authorized by a single-use token the database mints
for each run (`cron_tokens`), so there is no shared secret to manage and nobody else can trigger the job.

The **morning brief** (Settings → Morning brief) is emailed from your Gmail to yourself at the time you pick, in
your browser's time zone: today's meetings and free time, tasks due or overdue, and who's waiting on you. It needs
the `gmail.send` permission (send-only; it can't read or delete mail). One brief per day; if a run is missed it still
goes out up to 3 hours late, otherwise that day is skipped. Briefs carry "(Timon brief)" in the subject and are
excluded from Gmail sync. **Send test brief now** sends one immediately.

Setup: add the scope `https://www.googleapis.com/auth/gmail.send` under **Google Auth Platform → Data access**, run
`supabase/migrations/20261204000000_morning_brief.sql` (it enables `pg_cron` and `pg_net`), deploy the `gmail`,
`gmail-callback` and `cron` functions, then **Allow sending** in Settings.

## Time-aware Up next

Tasks can carry a rough estimate (15 min, 30 min, 1 h, 2 h+; unestimated counts as 30 min). With Calendar connected,
**Up next** is the most urgent task that fits before your next meeting; if the most urgent one is too big, a smaller
task that fits is suggested and Focus says when the bigger one can happen. The **Today** card and the morning brief
include a **suggested plan** that fills today's free time (until 6 PM) with tasks in priority order.

The planner lives in `supabase/functions/_shared/plan.ts` and is shared by the app (`src/lib/plan.ts` re-exports it)
and the morning brief, so both always agree. Migration: `20261205000000_task_estimates.sql`.

## Projects

Manage projects on the **Projects** page: **New project** (name + one of eight colors), and each project's **⋯** menu
for **Edit name & color** or **Delete** (asks for confirmation and deletes the project's tasks; the last project can't
be deleted). **Due soon** is computed: a project with open tasks due within two days, or overdue. New accounts start
with a single **Personal** project. Migration: `20261206000000_project_management.sql` (also removed the sample
projects and the old "Reset demo data").

## How data flows

- `src/lib/supabase.ts` — the Supabase client.
- `src/features/auth/AuthContext.tsx` — sign up / log in / log out via Supabase Auth.
- `src/data/api.ts` — all database reads and writes.
- `src/data/WorkspaceContext.tsx` — app state. Changes appear instantly (optimistic) and are saved in the
  background; if a save fails you get a toast and the app re-syncs from the server. It also re-syncs when you
  return to the tab, so edits from another device show up.
- Tasks store a real `due_date`; labels like "Today", "Tomorrow" and "Overdue" are derived from it (`src/lib/dates.ts`).

