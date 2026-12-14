alter table public.profiles
  add column if not exists default_quiz_question_count integer not null default 10
    check (default_quiz_question_count in (5, 10, 15, 20)),
  add column if not exists default_quiz_difficulty text not null default 'Medium'
    check (default_quiz_difficulty in ('Easy', 'Medium', 'Hard')),
  add column if not exists default_flashcard_set_size integer not null default 15
    check (default_flashcard_set_size in (10, 15, 20)),
  add column if not exists daily_study_goal integer not null default 20
    check (daily_study_goal in (10, 20, 30));
