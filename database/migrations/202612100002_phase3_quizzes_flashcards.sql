create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  document_id uuid not null references public.documents (id) on delete cascade,
  source_file_name text not null,
  title text not null check (char_length(trim(title)) between 1 and 200),
  difficulty text not null check (difficulty in ('easy', 'medium', 'hard')),
  questions jsonb not null check (
    jsonb_typeof(questions) = 'array'
    and jsonb_array_length(questions) between 1 and 20
  ),
  answers jsonb,
  score integer,
  percentage numeric(5, 2),
  status text not null default 'in_progress'
    check (status in ('in_progress', 'completed')),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  check (
    (status = 'in_progress'
      and answers is null
      and score is null
      and percentage is null
      and submitted_at is null)
    or
    (status = 'completed'
      and answers is not null
      and jsonb_typeof(answers) = 'object'
      and score is not null
      and score between 0 and jsonb_array_length(questions)
      and percentage is not null
      and percentage between 0 and 100
      and submitted_at is not null)
  )
);

create index if not exists quiz_attempts_user_submitted_idx
  on public.quiz_attempts (user_id, submitted_at desc);
create index if not exists quiz_attempts_user_created_idx
  on public.quiz_attempts (user_id, created_at desc);

create table if not exists public.quiz_attempt_keys (
  attempt_id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  answer_key jsonb not null check (
    jsonb_typeof(answer_key) = 'array'
    and jsonb_array_length(answer_key) between 1 and 20
  ),
  created_at timestamptz not null default now(),
  foreign key (attempt_id, user_id)
    references public.quiz_attempts (id, user_id) on delete cascade
);

create index if not exists quiz_attempt_keys_user_attempt_idx
  on public.quiz_attempt_keys (user_id, attempt_id);

drop trigger if exists quiz_attempts_set_updated_at on public.quiz_attempts;
create trigger quiz_attempts_set_updated_at
before update on public.quiz_attempts
for each row execute function public.set_updated_at();

alter table public.quiz_attempts enable row level security;
revoke all on public.quiz_attempts from public, anon, authenticated;
grant select on public.quiz_attempts to authenticated;
grant all on public.quiz_attempts to service_role;

drop policy if exists "Users can read their own quiz attempts"
  on public.quiz_attempts;
drop policy if exists "Users can read their completed quiz attempts"
  on public.quiz_attempts;
create policy "Users can read their own quiz attempts"
  on public.quiz_attempts for select
  using ((select auth.uid()) = user_id and status = 'completed');
drop policy if exists "Users can insert their own quiz drafts"
  on public.quiz_attempts;
drop policy if exists "Users can update their own quiz drafts"
  on public.quiz_attempts;
drop policy if exists "Users can delete their own quiz attempts"
  on public.quiz_attempts;

alter table public.quiz_attempt_keys enable row level security;
revoke all on public.quiz_attempt_keys from public, anon, authenticated;
grant all on public.quiz_attempt_keys to service_role;

create table if not exists public.flashcard_sets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  document_id uuid not null references public.documents (id) on delete cascade,
  source_file_name text not null,
  title text not null check (char_length(trim(title)) between 1 and 200),
  cards jsonb not null check (
    jsonb_typeof(cards) = 'array'
    and jsonb_array_length(cards) between 1 and 50
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists flashcard_sets_user_created_idx
  on public.flashcard_sets (user_id, created_at desc);
create index if not exists flashcard_sets_document_idx
  on public.flashcard_sets (document_id);

drop trigger if exists flashcard_sets_set_updated_at on public.flashcard_sets;
create trigger flashcard_sets_set_updated_at
before update on public.flashcard_sets
for each row execute function public.set_updated_at();

alter table public.flashcard_sets enable row level security;
revoke all on public.flashcard_sets from public, anon;
grant select, insert, update, delete on public.flashcard_sets to authenticated;
grant all on public.flashcard_sets to service_role;

drop policy if exists "Users can read their own flashcard sets"
  on public.flashcard_sets;
create policy "Users can read their own flashcard sets"
  on public.flashcard_sets for select
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their own flashcard sets"
  on public.flashcard_sets;
create policy "Users can insert their own flashcard sets"
  on public.flashcard_sets for insert
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.documents as d
      where d.id = flashcard_sets.document_id
        and d.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can update their own flashcard sets"
  on public.flashcard_sets;
create policy "Users can update their own flashcard sets"
  on public.flashcard_sets for update
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.documents as d
      where d.id = flashcard_sets.document_id
        and d.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can delete their own flashcard sets"
  on public.flashcard_sets;
create policy "Users can delete their own flashcard sets"
  on public.flashcard_sets for delete
  using ((select auth.uid()) = user_id);
