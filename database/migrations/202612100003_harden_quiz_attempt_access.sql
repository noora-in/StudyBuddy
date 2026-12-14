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
