# Database

Stint uses Supabase Postgres, reached only from the server through the secret
key (`SUPABASE_SERVICE_ROLE_KEY`). That key bypasses RLS, so every table has RLS
on with a deny-all policy: the public anon key can read or write nothing.

## Migrations

Run in filename order:

| File | What it does |
|---|---|
| `20261005000000_base_schema.sql` | Base tables: profiles, statuses, applications, interview_rounds, reminders, card_markers, plus the `set_updated_at()` trigger function and RLS |
| `20261006000000_session_features.sql` | status_events, public_shares, the username index, reminder indexes, the auto-archive index, plus data backfills |
| `20261007000000_tier3_polish.sql` | Pins the allowed values and defaults for theme and card size |
| `20261208000000_hardening.sql` | Pins the function's search_path, adds deny-all policies on the two newer tables, adds FKs to profiles, and drops the old `'medium'` default on `applications.card_size` (NULL means "follow the profile default") |

## Fresh database (new Supabase project)

**Option A: SQL editor.** In the Supabase dashboard, open **SQL Editor**. Paste
and run each file above, one at a time, in order.

**Option B: Supabase CLI.**

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

`db push` applies every file in `supabase/migrations/` that the project hasn't
recorded yet, in order.

Then put the project URL and secret key in `.env.local`, or in Vercel's
environment variables (Project Settings → API Keys). The app seeds each user's
statuses on first sign-in, so there is no data to load.

## Existing database (the current live project)

**Fully migrated as of 2026-12-08.** Every file above, including the
`card_size` drop-default at the end of `20261208000000_hardening.sql`, has
been applied. Its tables were created by hand before these files existed, so
**never run the base migration against it**; nothing in this folder needs to
run there today.

If you switch to the CLI for this project, first record that all four files
are already applied, so `db push` skips them:

```bash
supabase migration repair --status applied 20261005000000 20261006000000 20261007000000 20261208000000
```
