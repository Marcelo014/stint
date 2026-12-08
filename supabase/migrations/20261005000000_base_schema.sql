-- =============================================================================
-- Stint — base schema.
--
-- The tables as they existed BEFORE 20261006000000_session_features.sql.
-- Derived from a snapshot of the live database (2026-12-08) with everything
-- the later migrations add taken out, so that running the migrations in
-- filename order on an EMPTY database rebuilds the schema:
--
--   20261005000000_base_schema.sql        (this file)
--   20261006000000_session_features.sql   adds the username index,
--                                          status_events, reminders indexes +
--                                          RLS, public_shares and the
--                                          auto-archive scan index (its
--                                          profile columns/checks are already
--                                          here and are skipped)
--   20261007000000_tier3_polish.sql       pins theme / card-size values
--   20261208000000_hardening.sql          function search_path, remaining
--                                          deny-all policies, FKs
--
-- Do NOT run this against the existing production database: those tables
-- already exist. See supabase/README.md.
-- =============================================================================

create extension if not exists pgcrypto;


-- -----------------------------------------------------------------------------
-- updated_at trigger function
-- -----------------------------------------------------------------------------
-- search_path is pinned in 20261208000000_hardening.sql.
create or replace function public.set_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;


-- -----------------------------------------------------------------------------
-- profiles — one row per Clerk user
-- -----------------------------------------------------------------------------
-- profiles_username_lower_key is added by 20261006000000_session_features.sql.
--
-- Kept here although 20261006000000 also adds them: hide_avatar,
-- interview_reminder_days, deadline_reminder_days and the four named checks.
-- That migration guards each one (ADD COLUMN IF NOT EXISTS / a pg_constraint
-- lookup) so it skips them, and declaring them here makes the checks VALIDATED
-- as in the live snapshot — added by the migration they'd be NOT VALID.
create table public.profiles (
  clerk_user_id text primary key,
  display_name text,
  username text unique,
  profile_photo_url text,
  social_links jsonb default '{}'::jsonb,
  email_notifications_enabled boolean default true,
  default_reminder_hours integer default 24,
  auto_archive_days integer,
  default_card_size text default 'medium' check (default_card_size in ('small','medium','large')),
  dark_mode_preference text default 'light' check (dark_mode_preference in ('light','dark','system')),
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  hide_avatar boolean not null default false,
  interview_reminder_days integer not null default 2,
  deadline_reminder_days integer not null default 3,
  constraint profiles_auto_archive_days_range check (auto_archive_days is null or (auto_archive_days >= 1 and auto_archive_days <= 365)),
  constraint profiles_deadline_reminder_days_range check (deadline_reminder_days >= 0 and deadline_reminder_days <= 30),
  constraint profiles_interview_reminder_days_range check (interview_reminder_days >= 0 and interview_reminder_days <= 30),
  constraint profiles_username_format check (username is null or username ~ '^[a-z0-9][a-z0-9_-]{2,29}$')
);


-- -----------------------------------------------------------------------------
-- statuses — per-user status list (10 presets seeded by the app + custom)
-- -----------------------------------------------------------------------------
create table public.statuses (
  id uuid primary key default gen_random_uuid(),
  clerk_user_id text not null references public.profiles(clerk_user_id) on delete cascade,
  name text not null,
  color_hex text not null,
  is_preset boolean default false,
  is_hidden boolean default false,
  sort_order integer not null default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index statuses_user_idx on public.statuses (clerk_user_id);
create index statuses_user_sort_idx on public.statuses (clerk_user_id, sort_order);


-- -----------------------------------------------------------------------------
-- applications — the cards
-- -----------------------------------------------------------------------------
-- applications_auto_archive_scan_idx is added by 20261006000000.
create table public.applications (
  id uuid primary key default gen_random_uuid(),
  clerk_user_id text not null references public.profiles(clerk_user_id) on delete cascade,
  company_name text not null,
  job_title text not null,
  status_id uuid references public.statuses(id) on delete set null,
  date_applied date not null default current_date,
  job_url text,
  deadline date,
  salary text,
  recruiter_name text,
  recruiter_email text,
  source text,
  notes text,
  card_size text default 'medium' check (card_size in ('small','medium','large')),
  is_archived boolean default false,
  archived_at timestamptz,
  archived_reason text check (archived_reason in ('manual','auto')),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index applications_user_idx on public.applications (clerk_user_id);
create index applications_user_status_idx on public.applications (clerk_user_id, status_id);
create index applications_user_date_idx on public.applications (clerk_user_id, date_applied desc);
create index applications_user_updated_idx on public.applications (clerk_user_id, updated_at desc);
create index applications_user_archived_idx on public.applications (clerk_user_id, is_archived);


-- -----------------------------------------------------------------------------
-- interview_rounds — timeline entries on a card
-- -----------------------------------------------------------------------------
create table public.interview_rounds (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  clerk_user_id text not null references public.profiles(clerk_user_id) on delete cascade,
  round_type text not null,
  scheduled_date timestamptz,
  notes text,
  is_completed boolean default false,
  sort_order integer not null default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index interview_rounds_user_idx on public.interview_rounds (clerk_user_id);
create index interview_rounds_app_idx on public.interview_rounds (application_id);
create index interview_rounds_scheduled_idx on public.interview_rounds (scheduled_date) where (scheduled_date is not null);


-- -----------------------------------------------------------------------------
-- reminders
-- -----------------------------------------------------------------------------
-- reminders_due_idx, reminders_application_id_remind_at_idx and enabling RLS
-- are done by 20261006000000. No updated_at column, so no trigger.
create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  clerk_user_id text not null references public.profiles(clerk_user_id) on delete cascade,
  remind_at timestamptz not null,
  reminder_type text not null check (reminder_type in ('interview','deadline','custom','auto_archive')),
  message text,
  is_sent boolean default false,
  sent_at timestamptz,
  created_at timestamptz default now()
);
create index reminders_user_idx on public.reminders (clerk_user_id);
create index reminders_pending_idx on public.reminders (remind_at) where (is_sent = false);


-- -----------------------------------------------------------------------------
-- card_markers — the four flag toggles on a card
-- -----------------------------------------------------------------------------
create table public.card_markers (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications(id) on delete cascade,
  clerk_user_id text not null references public.profiles(clerk_user_id) on delete cascade,
  marker_type text not null check (marker_type in ('exclamation','star','pin','clock')),
  created_at timestamptz default now(),
  unique (application_id, marker_type)
);
create index card_markers_app_idx on public.card_markers (application_id);
create index card_markers_user_idx on public.card_markers (clerk_user_id);


-- -----------------------------------------------------------------------------
-- updated_at triggers
-- -----------------------------------------------------------------------------
-- public_shares_updated_at is created by 20261006000000 with its table.
create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger statuses_updated_at before update on public.statuses for each row execute function public.set_updated_at();
create trigger applications_updated_at before update on public.applications for each row execute function public.set_updated_at();
create trigger interview_rounds_updated_at before update on public.interview_rounds for each row execute function public.set_updated_at();


-- -----------------------------------------------------------------------------
-- Row Level Security — deny-all
-- -----------------------------------------------------------------------------
-- The app only ever uses the server-side secret key, which bypasses RLS. RLS
-- on with a false policy means the public anon key can read or write nothing.
-- reminders' RLS is switched on by 20261006000000 (its policy can be created
-- here first); status_events and public_shares get theirs from 20261006000000
-- and 20261208000000_hardening.sql.
alter table public.profiles enable row level security;
alter table public.statuses enable row level security;
alter table public.applications enable row level security;
alter table public.interview_rounds enable row level security;
alter table public.card_markers enable row level security;

create policy "deny all on profiles" on public.profiles for all to public using (false);
create policy "deny all on statuses" on public.statuses for all to public using (false);
create policy "deny all on applications" on public.applications for all to public using (false);
create policy "deny all on interview_rounds" on public.interview_rounds for all to public using (false);
create policy "deny all on reminders" on public.reminders for all to public using (false);
create policy "deny all on card_markers" on public.card_markers for all to public using (false);
