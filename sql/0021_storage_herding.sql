-- Security hardening of Storage.
--
-- 1. The "avatars" bucket is not used by the app, but it was public and any
--    logged-in user (signup is open) could upload any file of any size into
--    it. Remove its policies so nobody can write to it, and remove the bucket
--    itself if it is empty.
-- 2. The "files" bucket (admin uploads, read by everyone) gets a size cap.

begin;

drop policy if exists "avatars_insert_own" on storage.objects;
drop policy if exists "avatars_update_own" on storage.objects;
drop policy if exists "avatars_delete_own" on storage.objects;
drop policy if exists "avatars_public_read" on storage.objects;

update storage.buckets set public = false, file_size_limit = 1 where id = 'avatars';

do $$
begin
  if not exists (select 1 from storage.objects where bucket_id = 'avatars') then
    delete from storage.buckets where id = 'avatars';
  end if;
exception when others then
  -- Some Supabase versions refuse direct deletes here; the bucket is then
  -- left private, empty and unwritable, which is just as safe.
  null;
end $$;

update storage.buckets set file_size_limit = 50 * 1024 * 1024 where id = 'files';

commit;
