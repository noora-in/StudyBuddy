create table if not exists public.smart_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  document_id uuid references public.documents (id) on delete set null,
  source_file_name text not null,
  title text not null check (char_length(trim(title)) between 1 and 200),
  note_type text not null check (
    note_type in (
      'complete',
      'chapter_summary',
      'important_topics',
      'exam_prep',
      'quick_revision'
    )
  ),
  content_markdown text not null check (
    char_length(trim(content_markdown)) between 1 and 50000
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists smart_notes_user_created_idx
  on public.smart_notes (user_id, created_at desc);

create index if not exists smart_notes_document_idx
  on public.smart_notes (document_id)
  where document_id is not null;

drop trigger if exists smart_notes_set_updated_at on public.smart_notes;
create trigger smart_notes_set_updated_at
before update on public.smart_notes
for each row execute function public.set_updated_at();

alter table public.smart_notes enable row level security;
revoke all on public.smart_notes from public, anon;
grant select, insert, update, delete on public.smart_notes to authenticated;

drop policy if exists "Users can read their own smart notes" on public.smart_notes;
create policy "Users can read their own smart notes"
  on public.smart_notes for select
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their own smart notes" on public.smart_notes;
create policy "Users can insert their own smart notes"
  on public.smart_notes for insert
  with check (
    (select auth.uid()) = user_id
    and (
      document_id is null
      or exists (
        select 1
        from public.documents as d
        where d.id = smart_notes.document_id
          and d.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists "Users can update their own smart notes" on public.smart_notes;
create policy "Users can update their own smart notes"
  on public.smart_notes for update
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (
      document_id is null
      or exists (
        select 1
        from public.documents as d
        where d.id = smart_notes.document_id
          and d.user_id = (select auth.uid())
      )
    )
  );

drop policy if exists "Users can delete their own smart notes" on public.smart_notes;
create policy "Users can delete their own smart notes"
  on public.smart_notes for delete
  using ((select auth.uid()) = user_id);
