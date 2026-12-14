alter table public.profiles
  add column if not exists study_reminders_enabled boolean not null default true,
  add column if not exists milestone_summaries_enabled boolean not null default true,
  add column if not exists quiet_mode_enabled boolean not null default false;
