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

New accounts are seeded with sample projects, tasks, email and messages (there is no real Gmail/Slack sync yet).
**Settings → Reset demo data** restores that sample set.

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

## AI email triage

After each Gmail sync, the `gmail` Edge Function sends new emails to Claude (batches of 10, up to 20 per sync).
For each email Claude decides whether it **needs action from you**, sets a real priority (replacing Gmail's noisy
"Important" flag), picks a project, and, if action is needed, drafts a task with a due date taken from the email.
Suggestions appear on **Focus → Suggested from your inbox**; nothing becomes a task until you click **Accept**.

- Model: `claude-opus-5-5` at low effort (about 1¢ per email). Set the Edge Function secret
  `TRIAGE_MODEL=claude-haiku-5-5` for a much cheaper run.
- Requires the secret `ANTHROPIC_API_KEY` (from console.anthropic.com). Without it, sync works as before and triage is off.
- Email bodies are capped at 3,000 characters for triage (the full email is still stored). Email content is sent to
  the Anthropic API.
- An email whose triage fails is retried on the next sync, up to 3 times.

## How data flows

- `src/lib/supabase.ts` — the Supabase client.
- `src/features/auth/AuthContext.tsx` — sign up / log in / log out via Supabase Auth.
- `src/data/api.ts` — all database reads and writes.
- `src/data/WorkspaceContext.tsx` — app state. Changes appear instantly (optimistic) and are saved in the
  background; if a save fails you get a toast and the app re-syncs from the server. It also re-syncs when you
  return to the tab, so edits from another device show up.
- Tasks store a real `due_date`; labels like "Today", "Tomorrow" and "Overdue" are derived from it (`src/lib/dates.ts`).

