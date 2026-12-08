-- =============================================================================
-- Stint — hardening.
--
--   1. Pin set_updated_at()'s search_path (Supabase advisor:
--      function_search_path_mutable). now() lives in pg_catalog, which is
--      always searched, so an empty path is safe for this body.
--   2. Explicit deny-all policies on the two tables that had RLS on but no
--      policy (Supabase advisor: rls_enabled_no_policy). Behaviour is
--      unchanged — no policy already meant deny — but it's now stated.
--   3. Foreign keys from public_shares and status_events to profiles, so
--      deleting a profile cascades to them like every other child table.
--
-- Not idempotent (create policy / add constraint): run once.
-- =============================================================================

alter function public.set_updated_at() set search_path = '';

create policy "deny all on public_shares" on public.public_shares for all to public using (false);
create policy "deny all on status_events" on public.status_events for all to public using (false);

alter table public.public_shares add constraint public_shares_clerk_user_id_fkey foreign key (clerk_user_id) references public.profiles(clerk_user_id) on delete cascade;
alter table public.status_events add constraint status_events_clerk_user_id_fkey foreign key (clerk_user_id) references public.profiles(clerk_user_id) on delete cascade;

-- tier3_polish intended NULL = "follow profile default" but never dropped the old 'medium' default.
alter table public.applications alter column card_size drop default;
