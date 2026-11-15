-- 97: duties. Work that belongs to a position, not to a person's name (Isaac 2026-11-15).
-- users.duties is a list of short names. The app reads it to decide who gets, for example, the missing-export reminder (audit_export)
-- or the complaint tickets (ticket_owner). Replacing or renaming a person then never moves the work: give the duty to the new person.
-- Purely additive. Until this is run the app keeps using the previous holders, so nothing changes.
-- The users table has column-level read rights (migration 94), so the new column needs its own grant.
alter table public.users add column if not exists duties text[] not null default '{}';
grant select (duties) on public.users to authenticated;

-- today's holders (a one-time hand-over by name is fine in a migration; the app itself never looks at names for these)
update public.users set duties = array_append(duties, 'audit_export') where name = 'Amanda' and not ('audit_export' = any(duties));
update public.users set duties = array_append(duties, 'ticket_owner') where name = 'Terrance' and not ('ticket_owner' = any(duties));

-- to move a duty later (example):
--   update public.users set duties = array_remove(duties, 'ticket_owner') where name = 'Terrance';
--   update public.users set duties = array_append(duties, 'ticket_owner') where name = 'New Person';
