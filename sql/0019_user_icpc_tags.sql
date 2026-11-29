-- Diagnoser tab: users can put their own keywords (stikkord) on favourite
-- ICPC-2 codes, e.g. "førerkort", shown after the code name and searchable.
-- At most 8 keywords per code. Row level security from sql/0017 still applies.

begin;

alter table public.user_icpc add column if not exists tags text[] not null default '{}';

alter table public.user_icpc drop constraint if exists user_icpc_tags_size;
alter table public.user_icpc add constraint user_icpc_tags_size
  check (cardinality(tags) <= 8 and char_length(array_to_string(tags, ',')) <= 240);

commit;
