-- The Lenker tab became a start.me-style board with its own format
-- (lib/linkBoard.ts). It is stored in a new column so the old `widgets`
-- column stays untouched, as a backup of each user's earlier page.
alter table public.user_dashboards add column if not exists page jsonb;
alter table public.user_dashboards drop constraint if exists user_dashboards_page_size;
alter table public.user_dashboards
  add constraint user_dashboards_page_size check (page is null or octet_length(page::text) <= 1000000);
