-- News items the admin has published or rejected from the suggestions in
-- /admin/nyheter. Published items are shown under "Utvalgt for fastleger" on
-- the Nyheter tab; rejected items are kept so they are not suggested again.
-- Everyone can read published items. Only the server (service role) writes.

begin;

create table if not exists public.news_picks (
  link text primary key,
  title text not null,
  summary text,
  source text not null,
  published_at timestamptz,
  score smallint not null default 0,
  category text,
  reasons text[] not null default '{}',
  note text,
  status text not null check (status in ('publisert', 'avvist')),
  decided_at timestamptz not null default now(),
  constraint news_picks_sizes check (
    char_length(link) <= 2000 and char_length(title) <= 400
    and coalesce(char_length(summary), 0) <= 1000 and coalesce(char_length(note), 0) <= 600
  )
);

create index if not exists news_picks_status_decided_idx on public.news_picks (status, decided_at desc);

alter table public.news_picks enable row level security;

revoke all on public.news_picks from anon, authenticated;
grant select on public.news_picks to anon, authenticated;
grant select, insert, update, delete on public.news_picks to service_role;

drop policy if exists "news_picks_read_published" on public.news_picks;
create policy "news_picks_read_published"
  on public.news_picks for select to anon, authenticated
  using (status = 'publisert');

commit;
