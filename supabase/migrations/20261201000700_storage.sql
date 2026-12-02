-- Storage buckets and policies
-- Source: docs/database.md section 7

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('materials', 'materials', false, 524288000, array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg', 'image/png', 'image/heic', 'image/webp',
    'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/aac', 'audio/webm',
    'video/mp4', 'video/quicktime']),
  ('podcast-audio', 'podcast-audio', false, 104857600, array['audio/mpeg', 'audio/mp4', 'audio/aac']),
  ('avatars', 'avatars', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

-- materials
create policy "materials: owner read" on storage.objects for select to authenticated
  using (bucket_id = 'materials' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "materials: owner upload into pending material" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'materials'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
    and exists (
      select 1 from public.materials m
      where m.id::text = (storage.foldername(name))[2]
        and m.user_id = (select auth.uid())
        and m.status = 'uploading'
        and (m.storage_path = name                         -- the path assigned by create_material
             or (m.kind = 'image'                          -- photo scan: extra pages page-2 .. page-30
                 and name ~ ('^' || m.user_id::text || '/' || m.id::text || '/page-([2-9]|[12][0-9]|30)$')))
        and m.created_at > now() - interval '1 day'));     -- unfinished uploads expire (private.expire_pending_materials)
create policy "materials: owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'materials' and (storage.foldername(name))[1] = (select auth.uid()::text));
-- no update policy: files are immutable (no upsert)

-- podcast-audio: written by workers with the secret key; owner may only read
create policy "podcast-audio: owner read" on storage.objects for select to authenticated
  using (bucket_id = 'podcast-audio' and (storage.foldername(name))[1] = (select auth.uid()::text));

-- avatars
create policy "avatars: owner read" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "avatars: owner upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "avatars: owner replace" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid()::text))
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "avatars: owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid()::text));

