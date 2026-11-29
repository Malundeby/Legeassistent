-- Diagnoser tab: each signed-in user's favourite ICPC-2 codes (star) and how
-- often they have copied each code, for the "Mest brukt" top 10. One row per
-- user and code. Only the owner can read or change their rows. Copies are
-- counted with icpc_copied() so the increment is atomic.

begin;

create table if not exists public.user_icpc (
  user_id uuid not null references auth.users (id) on delete cascade,
  code text not null,
  starred boolean not null default false,
  copies integer not null default 0,
  last_copied_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, code),
  constraint user_icpc_code_format check (code ~ '^[A-Z][0-9]{2}$'),
  constraint user_icpc_copies_nonneg check (copies >= 0)
);

alter table public.user_icpc enable row level security;

revoke all on public.user_icpc from anon;
grant select, insert, update, delete on public.user_icpc to authenticated;
grant select, insert, update, delete on public.user_icpc to service_role;

drop policy if exists "user_icpc_own" on public.user_icpc;
create policy "user_icpc_own"
  on public.user_icpc for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Count one copy of a code for the signed-in user. Runs with the caller's
-- rights, so row level security still applies.
create or replace function public.icpc_copied(p_code text)
returns void
language sql
security invoker
set search_path = ''
as $$
  insert into public.user_icpc (user_id, code, copies, last_copied_at, updated_at)
  values ((select auth.uid()), p_code, 1, now(), now())
  on conflict (user_id, code) do update
    set copies = public.user_icpc.copies + 1,
        last_copied_at = now(),
        updated_at = now();
$$;

revoke all on function public.icpc_copied(text) from public, anon;
grant execute on function public.icpc_copied(text) to authenticated;

commit;
