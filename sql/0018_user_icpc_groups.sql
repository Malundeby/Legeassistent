-- Diagnoser tab: users can sort their favourite ICPC-2 codes into named
-- groups (e.g. "Luftveier"). The group is a name on each row; a group exists
-- as long as one code has it. Row level security from sql/0017 still applies.

begin;

alter table public.user_icpc add column if not exists grp text;

alter table public.user_icpc drop constraint if exists user_icpc_grp_size;
alter table public.user_icpc add constraint user_icpc_grp_size
  check (grp is null or char_length(grp) between 1 and 40);

commit;
