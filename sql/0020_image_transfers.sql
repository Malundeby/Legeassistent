-- Photo transfer from phone to PC (Bilder tab).
--
-- Images are encrypted on the phone with a key that only exists in the QR code
-- (after # in the link, never sent to a server). The preferred path is a direct
-- WebRTC connection where nothing is stored. Only when that fails is the
-- ENCRYPTED image kept here, until the PC fetches it (and deletes it at once),
-- for at most 10 minutes. Supabase never sees a readable image.
--
-- image_transfers: one row per QR code. Holds no content, only times and counts,
-- and is kept for 90 days as a log. image_transfer_items: encrypted images in
-- transit.

begin;

create table if not exists public.image_transfers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  -- The QR code must be scanned within 10 minutes; the session then lasts 30 minutes.
  claimed_at timestamptz,
  expires_at timestamptz not null default now() + interval '30 minutes',
  closed_at timestamptz,
  direct_count int not null default 0 check (direct_count between 0 and 100),
  stored_count int not null default 0 check (stored_count between 0 and 100)
);

create index if not exists image_transfers_user_idx on public.image_transfers (user_id, created_at desc);

create table if not exists public.image_transfer_items (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references public.image_transfers (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  iv text not null check (length(iv) <= 32),
  data text not null check (octet_length(data) <= 8000000)
);

create index if not exists image_transfer_items_transfer_idx on public.image_transfer_items (transfer_id);
create index if not exists image_transfer_items_created_idx on public.image_transfer_items (created_at);

alter table public.image_transfers enable row level security;
alter table public.image_transfer_items enable row level security;

revoke all on public.image_transfers from anon;
revoke all on public.image_transfer_items from anon;
grant select, insert, update, delete on public.image_transfers to authenticated;
grant select, insert, delete on public.image_transfer_items to authenticated;
grant all on public.image_transfers to service_role;
grant all on public.image_transfer_items to service_role;

drop policy if exists "image_transfers_own" on public.image_transfers;
create policy "image_transfers_own"
  on public.image_transfers for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "image_transfer_items_read_own" on public.image_transfer_items;
create policy "image_transfer_items_read_own"
  on public.image_transfer_items for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "image_transfer_items_delete_own" on public.image_transfer_items;
create policy "image_transfer_items_delete_own"
  on public.image_transfer_items for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Only into your own session, while it is open.
drop policy if exists "image_transfer_items_insert_own_open" on public.image_transfer_items;
create policy "image_transfer_items_insert_own_open"
  on public.image_transfer_items for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.image_transfers t
      where t.id = transfer_id
        and t.user_id = (select auth.uid())
        and t.claimed_at is not null
        and t.closed_at is null
        and t.expires_at > now()
    )
  );

-- Limits: at most 30 QR codes per user per hour, 20 stored images per session,
-- and the client cannot stretch a session or move its times.
create or replace function public.image_transfers_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if (select count(*) from public.image_transfers
        where user_id = new.user_id and created_at > now() - interval '1 hour') >= 30 then
      raise exception 'For mange overføringer siste time';
    end if;
    new.created_at := now();
    new.expires_at := now() + interval '30 minutes';
    new.claimed_at := null;
    new.closed_at := null;
    new.direct_count := 0;
    new.stored_count := 0;
    return new;
  end if;
  -- UPDATE
  new.id := old.id;
  new.user_id := old.user_id;
  new.created_at := old.created_at;
  new.expires_at := old.expires_at;
  if old.claimed_at is not null then
    new.claimed_at := old.claimed_at;
  elsif new.claimed_at is not null then
    if old.created_at < now() - interval '10 minutes' or old.closed_at is not null then
      raise exception 'QR-koden er utløpt';
    end if;
    new.claimed_at := now();
  end if;
  if old.closed_at is not null then
    new.closed_at := old.closed_at;
  elsif new.closed_at is not null then
    new.closed_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists image_transfers_guard on public.image_transfers;
create trigger image_transfers_guard
  before insert or update on public.image_transfers
  for each row execute function public.image_transfers_guard();

create or replace function public.image_transfer_items_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.created_at := now();
  update public.image_transfers
     set stored_count = stored_count + 1
   where id = new.transfer_id and stored_count < 20;
  if not found then
    raise exception 'Maks 20 bilder per overføring';
  end if;
  return new;
end;
$$;

drop trigger if exists image_transfer_items_guard on public.image_transfer_items;
create trigger image_transfer_items_guard
  before insert on public.image_transfer_items
  for each row execute function public.image_transfer_items_guard();

revoke all on function public.image_transfers_guard() from public, anon, authenticated;
revoke all on function public.image_transfer_items_guard() from public, anon, authenticated;

-- Realtime: the phone and the PC talk on the private channel "img:<session id>"
-- (connection setup and "new image" notices, never image content). Only the
-- owner of an open session may listen or send.
drop policy if exists "image_transfer_channel_read" on realtime.messages;
create policy "image_transfer_channel_read"
  on realtime.messages for select to authenticated
  using (
    realtime.topic() like 'img:%'
    and exists (
      select 1 from public.image_transfers t
      where t.id::text = substr(realtime.topic(), 5)
        and t.user_id = (select auth.uid())
        and t.closed_at is null
        and t.expires_at > now()
    )
  );

drop policy if exists "image_transfer_channel_write" on realtime.messages;
create policy "image_transfer_channel_write"
  on realtime.messages for insert to authenticated
  with check (
    realtime.topic() like 'img:%'
    and exists (
      select 1 from public.image_transfers t
      where t.id::text = substr(realtime.topic(), 5)
        and t.user_id = (select auth.uid())
        and t.closed_at is null
        and t.expires_at > now()
    )
  );

-- Clean-up every minute: encrypted images older than 10 minutes, closed or
-- expired sessions' images, and the content-free log after 90 days.
create or replace function public.image_transfers_cleanup()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.image_transfer_items i
   where i.created_at < now() - interval '10 minutes'
      or exists (
        select 1 from public.image_transfers t
        where t.id = i.transfer_id and (t.closed_at is not null or t.expires_at < now())
      );
  delete from public.image_transfers where created_at < now() - interval '90 days';
$$;

revoke all on function public.image_transfers_cleanup() from public, anon, authenticated;

select cron.unschedule('image-transfers-cleanup')
 where exists (select 1 from cron.job where jobname = 'image-transfers-cleanup');
select cron.schedule('image-transfers-cleanup', '* * * * *', 'select public.image_transfers_cleanup()');

commit;
