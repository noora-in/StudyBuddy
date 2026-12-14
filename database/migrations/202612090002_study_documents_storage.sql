insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('study-documents', 'study-documents', false, 10485760, array['application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = 10485760,
      allowed_mime_types = array['application/pdf'];

drop policy if exists "Users can read their own study PDFs" on storage.objects;
create policy "Users can read their own study PDFs"
  on storage.objects for select
  using (
    bucket_id = 'study-documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users can upload their own study PDFs" on storage.objects;
create policy "Users can upload their own study PDFs"
  on storage.objects for insert
  with check (
    bucket_id = 'study-documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and lower(storage.extension(name)) = 'pdf'
  );

drop policy if exists "Users can update their own study PDFs" on storage.objects;
create policy "Users can update their own study PDFs"
  on storage.objects for update
  using (
    bucket_id = 'study-documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'study-documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and lower(storage.extension(name)) = 'pdf'
  );

drop policy if exists "Users can delete their own study PDFs" on storage.objects;
create policy "Users can delete their own study PDFs"
  on storage.objects for delete
  using (
    bucket_id = 'study-documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
