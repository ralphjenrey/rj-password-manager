-- 04: move every PIN check into the database.
-- Run this in the Supabase SQL editor BEFORE deploying the app code that calls these functions.
--
-- After this:
--   * the browser can no longer read pin_hash (it could be guessed offline: only 1,000,000 PINs)
--   * the browser can no longer insert or overwrite a PIN row directly
--   * 5 wrong PINs lock the vault for 15 minutes
-- Existing PINs keep working: bcryptjs hashes ($2a$/$2b$) are checked with pgcrypto's crypt().

create extension if not exists pgcrypto with schema extensions;

alter table public.user_pins add column if not exists failed_attempts integer not null default 0;
alter table public.user_pins add column if not exists locked_until timestamptz;

-- Row-level security stays on, with no policy left: signed-in users get no direct access at all.
-- The functions below are SECURITY DEFINER, so they still can.
drop policy if exists "Users can only see their own pins" on public.user_pins;
alter table public.user_pins enable row level security;
revoke all on public.user_pins from anon, authenticated;

-- Does the signed-in user have a PIN yet?
create or replace function public.has_pin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select exists (select 1 from public.user_pins where user_id = auth.uid());
$fn$;

-- Create the PIN. Only works once: an existing PIN cannot be overwritten from the browser.
create or replace function public.set_pin(new_pin text)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if new_pin is null or new_pin !~ '^[0-9]{6}$' then
    raise exception 'PIN must be 6 digits' using errcode = '22023';
  end if;

  insert into public.user_pins (user_id, pin_hash, is_verified)
  values (auth.uid(), extensions.crypt(new_pin, extensions.gen_salt('bf', 10)), true);
exception
  when unique_violation then
    raise exception 'A PIN is already set for this account' using errcode = '42501';
end;
$fn$;

-- Check a PIN with an attempt limit. Returns {status, attempts_left, locked_until}
-- where status is 'ok', 'wrong', 'locked' or 'no_pin'.
create or replace function public.verify_pin(pin text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  max_attempts constant integer := 5;
  lock_for constant interval := interval '15 minutes';
  r public.user_pins%rowtype;
  stored text;
  attempts integer;
  until timestamptz;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;

  select * into r from public.user_pins where user_id = auth.uid() for update;
  if not found then
    return jsonb_build_object('status', 'no_pin');
  end if;

  if r.locked_until is not null and r.locked_until > now() then
    return jsonb_build_object('status', 'locked', 'locked_until', r.locked_until);
  end if;

  -- pgcrypto reads $2a$ bcrypt; $2b$ (newer bcryptjs) is the same algorithm for these inputs
  stored := replace(r.pin_hash, '$2b$', '$2a$');
  if pin ~ '^[0-9]{6}$' and extensions.crypt(pin, stored) = stored then
    update public.user_pins set failed_attempts = 0, locked_until = null where id = r.id;
    return jsonb_build_object('status', 'ok');
  end if;

  attempts := r.failed_attempts + 1;
  if attempts >= max_attempts then
    until := now() + lock_for;
    update public.user_pins set failed_attempts = 0, locked_until = until where id = r.id;
    return jsonb_build_object('status', 'locked', 'locked_until', until);
  end if;

  update public.user_pins set failed_attempts = attempts, locked_until = null where id = r.id;
  return jsonb_build_object('status', 'wrong', 'attempts_left', max_attempts - attempts);
end;
$fn$;

revoke all on function public.has_pin() from public, anon;
revoke all on function public.set_pin(text) from public, anon;
revoke all on function public.verify_pin(text) from public, anon;
grant execute on function public.has_pin() to authenticated;
grant execute on function public.set_pin(text) to authenticated;
grant execute on function public.verify_pin(text) to authenticated;
