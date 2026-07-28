-- Terence (admin) and Terrance (tech) were seeded as two separate people
-- from day one, differentiated only to avoid a PIN clash (see migration
-- 28's comment). Client confirmed they're actually the same person --
-- Terence is correct; the tech-role "Terrance" duplicate is removed.
-- Verified zero references to Terrance's user_id across every FK'd table
-- (service_requests, tickets, qc_events, billing_entries, audit_log, etc)
-- before deleting -- no historical data is lost.
DELETE FROM public.users WHERE name = 'Terrance' AND role = 'tech';

-- The deleted row was the one holding this person's real corporate email
-- and client-provided password (from migration 30) -- carry both onto
-- the surviving Terence record instead of losing them.
UPDATE public.users SET email = 'tstanton@softwavetrt.com',
  pin = extensions.crypt('Sw@Charge42', extensions.gen_salt('bf'))
  WHERE name = 'Terence';
