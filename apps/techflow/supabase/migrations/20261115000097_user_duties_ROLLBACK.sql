-- Rollback of 97: remove the duties column. The app falls back to the previous holders.
alter table public.users drop column if exists duties;
