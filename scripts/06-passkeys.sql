-- 06: passkeys kept in the vault (the extension creates and uses them, Bitwarden-style).
-- Run in the Supabase SQL editor after 05.
--
-- Each row is one passkey. Everything about it (the site, the account name, the credential id and
-- the private key) is in `data`, encrypted in the browser with the vault key. The server cannot
-- read it, nor tell which sites the passkeys are for.

create table if not exists public.passkeys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  data text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

alter table public.passkeys enable row level security;

drop policy if exists "Users manage their own passkeys" on public.passkeys;
create policy "Users manage their own passkeys" on public.passkeys
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

revoke all on public.passkeys from anon;
grant select, insert, update, delete on public.passkeys to authenticated;

create index if not exists passkeys_user_id_idx on public.passkeys (user_id);
