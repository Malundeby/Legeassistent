-- Hurtigkoder for fraser, brukt av nettleserutvidelsen (extension/).
-- En kode lagres uten punktum: "rygg" utløses av ".rygg" + mellomrom.
-- user_phrases.source_* husker hvilken fellesfrase en egen kopi kom fra.
begin;

alter table public.phrases
  add column if not exists shortcut text
  constraint phrases_shortcut_format check (shortcut is null or shortcut ~ '^[a-z0-9æøåäöéü_-]{1,40}$');
create unique index if not exists phrases_shortcut_key on public.phrases (shortcut) where shortcut is not null;

alter table public.user_phrases
  add column if not exists shortcut text
  constraint user_phrases_shortcut_format check (shortcut is null or shortcut ~ '^[a-z0-9æøåäöéü_-]{1,40}$'),
  add column if not exists source_phrase_id uuid references public.phrases (id) on delete set null,
  add column if not exists source_updated_at timestamptz;
create unique index if not exists user_phrases_shortcut_key on public.user_phrases (user_id, shortcut) where shortcut is not null;
create index if not exists user_phrases_source_idx on public.user_phrases (source_phrase_id);

commit;
