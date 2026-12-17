-- ============================================================
-- Password reset tokens (custom "forgot password" flow)
--
-- The app uses Supabase Auth for credentials, so the backend never
-- stores or hashes passwords itself. This table only stores the
-- SHA-256 HASH of a reset token (the raw token is emailed and never
-- persisted) plus its 30-minute expiry. The backend (service role)
-- is the only writer; a successful reset writes the new password via
-- the Supabase admin API and clears all of the user's tokens.
-- ============================================================

create table if not exists public.password_resets (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  email       text not null,
  token_hash  text not null unique,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);

create index if not exists password_resets_user_id_idx
  on public.password_resets (user_id);

-- RLS on, with NO policies: only the service-role backend may read/write.
-- The frontend (anon/authenticated) can never touch this table directly.
alter table public.password_resets enable row level security;

-- ------------------------------------------------------------
-- Resolve a user id from an email address. PostgREST does not expose
-- the `auth` schema, so a SECURITY DEFINER helper is used. Locked down
-- to the service role so the public API cannot enumerate accounts.
-- ------------------------------------------------------------
create or replace function public.get_user_id_by_email(p_email text)
returns uuid
language sql
security definer
set search_path = public, auth
as $$
  select id from auth.users where lower(email) = lower(p_email) limit 1;
$$;

revoke all on function public.get_user_id_by_email(text) from public, anon, authenticated;
grant execute on function public.get_user_id_by_email(text) to service_role;

-- ------------------------------------------------------------
-- Atomically issue a fresh reset token: removes ALL previous tokens
-- for the user (so only the newest link is ever valid) and inserts the
-- new hashed token. Returns the user id, or NULL if the email is unknown
-- (the caller still returns a generic response to avoid enumeration).
-- ------------------------------------------------------------
create or replace function public.create_password_reset(
  p_email      text,
  p_token_hash text,
  p_expires_at timestamptz
)
returns uuid
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user_id uuid;
  v_email   text;
begin
  select id, email into v_user_id, v_email
  from auth.users
  where lower(email) = lower(p_email)
  limit 1;

  if v_user_id is null then
    return null;
  end if;

  delete from public.password_resets where user_id = v_user_id;

  insert into public.password_resets (user_id, email, token_hash, expires_at)
  values (v_user_id, v_email, p_token_hash, p_expires_at);

  return v_user_id;
end;
$$;

revoke all on function public.create_password_reset(text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.create_password_reset(text, text, timestamptz) to service_role;
