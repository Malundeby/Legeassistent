-- Index for the foreign key content_items.category_id (Supabase performance advisor).
create index if not exists content_items_category_id_idx on public.content_items (category_id);
