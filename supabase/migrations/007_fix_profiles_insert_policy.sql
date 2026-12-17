-- ============================================================
-- Fix: profiles RLS blocked the client "Save Changes" upsert.
--
-- profile table had RLS enabled with only SELECT + UPDATE policies.
-- The account page calls supabase.from('profiles').upsert(...), which
-- performs an INSERT ... ON CONFLICT when the row is missing (the case
-- for OAuth users whose handle_new_user row was never created), and that
-- INSERT was rejected with:
--   "new row violates row-level security policy for table profiles"
--
-- Allow a signed-in user to insert and update only their own row.
-- ============================================================

drop policy if exists "profiles_own_insert" on public.profiles;
create policy "profiles_own_insert" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "profiles_own_update" on public.profiles;
create policy "profiles_own_update" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);
