alter table public.profiles
  add column if not exists phone_number text
    check (
      phone_number is null
      or phone_number ~ '^[+]?[1-9][0-9]{6,14}$'
    );
