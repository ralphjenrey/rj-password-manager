-- 05: zero-knowledge vault. Run in the Supabase SQL editor (after 04) BEFORE deploying the app
-- code that calls these functions.
--
-- The browser now encrypts every login with a random vault key. That key is stored here only in
-- wrapped (encrypted) form, twice: once under a key made from the master password, once under the
-- recovery key. Neither the master password nor the recovery key ever reaches the server, so the
-- server cannot decrypt anything.
--
-- The PIN still guards the vault: the wrapped key is only handed out for 8 hours after a correct
-- PIN, so a stolen session alone cannot even start guessing the master password.

-- ---------------------------------------------------------------------------------------------
-- PIN: remember for 8 hours that the PIN was entered (replaces verify_pin and set_pin from 04)
-- ---------------------------------------------------------------------------------------------

alter table public.user_pins add column if not exists unlocked_until timestamptz;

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

  insert into public.user_pins (user_id, pin_hash, is_verified, unlocked_until)
  values (auth.uid(), extensions.crypt(new_pin, extensions.gen_salt('bf', 10)), true, now() + interval '8 hours');
exception
  when unique_violation then
    raise exception 'A PIN is already set for this account' using errcode = '42501';
end;
$fn$;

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

  stored := replace(r.pin_hash, '$2b$', '$2a$');
  if pin ~ '^[0-9]{6}$' and extensions.crypt(pin, stored) = stored then
    update public.user_pins
      set failed_attempts = 0, locked_until = null, unlocked_until = now() + interval '8 hours'
      where id = r.id;
    return jsonb_build_object('status', 'ok');
  end if;

  attempts := r.failed_attempts + 1;
  if attempts >= max_attempts then
    until := now() + lock_for;
    update public.user_pins set failed_attempts = 0, locked_until = until, unlocked_until = null where id = r.id;
    return jsonb_build_object('status', 'locked', 'locked_until', until);
  end if;

  update public.user_pins set failed_attempts = attempts, locked_until = null where id = r.id;
  return jsonb_build_object('status', 'wrong', 'attempts_left', max_attempts - attempts);
end;
$fn$;

-- Sign-out: the PIN has to be entered again.
create or replace function public.lock_vault()
returns void
language sql
security definer
set search_path = ''
as $fn$
  update public.user_pins set unlocked_until = null where user_id = auth.uid();
$fn$;

-- Internal: was the PIN entered recently? Not callable from the app.
create or replace function public.pin_unlocked()
returns boolean
language sql
stable
security definer
set search_path = ''
as $fn$
  select exists (
    select 1 from public.user_pins
    where user_id = auth.uid() and unlocked_until is not null and unlocked_until > now()
  );
$fn$;

-- ---------------------------------------------------------------------------------------------
-- The wrapped vault key
-- ---------------------------------------------------------------------------------------------

create table if not exists public.vault_keys (
  user_id uuid primary key references auth.users(id) on delete cascade,
  kdf text not null,
  kdf_iterations integer not null,
  kdf_salt text not null,
  wrapped_key_password text not null,
  wrapped_key_recovery text not null,
  -- bcrypt of a value derived from the master password / recovery key (not the key itself).
  -- Proves knowledge of one of them before the wrapped key may be replaced.
  password_proof_hash text not null,
  recovery_proof_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- No policies: the app reaches this table only through the functions below.
alter table public.vault_keys enable row level security;
revoke all on public.vault_keys from anon, authenticated;

-- The wrapped key and the settings needed to unwrap it, or null if the vault is not set up yet.
create or replace function public.get_vault_key()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  k public.vault_keys%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if not public.pin_unlocked() then
    raise exception 'pin_required' using errcode = '42501';
  end if;

  select * into k from public.vault_keys where user_id = auth.uid();
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'kdf', k.kdf,
    'kdf_iterations', k.kdf_iterations,
    'kdf_salt', k.kdf_salt,
    'wrapped_key_password', k.wrapped_key_password,
    'wrapped_key_recovery', k.wrapped_key_recovery
  );
end;
$fn$;

-- First-time setup. Only once: an existing key can only be replaced with rewrap_vault_key.
create or replace function public.create_vault_key(k jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if not public.pin_unlocked() then
    raise exception 'pin_required' using errcode = '42501';
  end if;
  if coalesce((k->>'kdf_iterations')::integer, 0) < 600000 then
    raise exception 'kdf_iterations too low' using errcode = '22023';
  end if;

  insert into public.vault_keys (
    user_id, kdf, kdf_iterations, kdf_salt, wrapped_key_password, wrapped_key_recovery,
    password_proof_hash, recovery_proof_hash
  ) values (
    auth.uid(), k->>'kdf', (k->>'kdf_iterations')::integer, k->>'kdf_salt',
    k->>'wrapped_key_password', k->>'wrapped_key_recovery',
    extensions.crypt(k->>'password_proof', extensions.gen_salt('bf', 10)),
    extensions.crypt(k->>'recovery_proof', extensions.gen_salt('bf', 10))
  );
exception
  when unique_violation then
    raise exception 'vault_exists' using errcode = '42501';
  when not_null_violation then
    raise exception 'missing fields' using errcode = '22023';
end;
$fn$;

-- New master password: allowed with proof of the old master password OR of the recovery key.
-- Returns false if the proof is wrong.
create or replace function public.rewrap_vault_key(proof text, k jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  cur public.vault_keys%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '28000';
  end if;
  if not public.pin_unlocked() then
    raise exception 'pin_required' using errcode = '42501';
  end if;
  if coalesce((k->>'kdf_iterations')::integer, 0) < 600000 then
    raise exception 'kdf_iterations too low' using errcode = '22023';
  end if;

  select * into cur from public.vault_keys where user_id = auth.uid() for update;
  if not found then
    return false;
  end if;
  if extensions.crypt(proof, cur.password_proof_hash) <> cur.password_proof_hash
     and extensions.crypt(proof, cur.recovery_proof_hash) <> cur.recovery_proof_hash then
    return false;
  end if;

  update public.vault_keys set
    kdf = k->>'kdf',
    kdf_iterations = (k->>'kdf_iterations')::integer,
    kdf_salt = k->>'kdf_salt',
    wrapped_key_password = k->>'wrapped_key_password',
    password_proof_hash = extensions.crypt(k->>'password_proof', extensions.gen_salt('bf', 10)),
    -- the recovery wrap does not depend on the master password, so it stays as it is
    updated_at = now()
  where user_id = auth.uid();
  return true;
end;
$fn$;

revoke all on function public.pin_unlocked() from public, anon, authenticated;
revoke all on function public.lock_vault() from public, anon;
revoke all on function public.get_vault_key() from public, anon;
revoke all on function public.create_vault_key(jsonb) from public, anon;
revoke all on function public.rewrap_vault_key(text, jsonb) from public, anon;
grant execute on function public.lock_vault() to authenticated;
grant execute on function public.get_vault_key() to authenticated;
grant execute on function public.create_vault_key(jsonb) to authenticated;
grant execute on function public.rewrap_vault_key(text, jsonb) to authenticated;
