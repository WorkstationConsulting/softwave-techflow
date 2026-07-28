-- Adds a real corporate email per user (contact/reference only -- login
-- still goes through the pin/password column via check_tech_pin(), not
-- Supabase Auth; see auth_user_id for the separate unused SSO-linking
-- column) and widens passwords to the client-provided Sw@Word## pattern,
-- replacing the interim firstname+digits passwords from migration 29.
--
-- Also adds Shaun Onuorah as a new CS-role hire, matching the flag
-- defaults of the other 'cs' users (Aiden, Erica, Kevin): can_room_qc,
-- can_final_qc, can_stage_ship all false.
--
-- Three currently-active users (Terence, Alex) and two inactive ones
-- (Aiden, Erica) were not part of the client's list and are left
-- untouched -- no email, PIN unchanged.
--
-- Name-mapping note: "Jeiden Lash" in the client's list is Leithan's
-- legal name (email initial "l" in llash@ confirms it); "Nicholas Le" is
-- Nick. Confirmed with the client before applying.
--
-- Note on committing these: see the README's "Note on committing real
-- PINs" -- same accepted tradeoff as before (attribution-only, not the
-- real security boundary, which is Supabase Auth + RLS).

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS email TEXT;

UPDATE public.users SET pin = extensions.crypt('Sw@Recharge24', extensions.gen_salt('bf')) WHERE name = 'Isaac';
UPDATE public.users SET pin = extensions.crypt('Sw#Field58', extensions.gen_salt('bf')), email = 'dchaffinjr@softwavetrt.com' WHERE name = 'Danny';
UPDATE public.users SET pin = extensions.crypt('Sw@Tech31', extensions.gen_salt('bf')), email = 'mmalm@softwavetrt.com' WHERE name = 'Michael';
UPDATE public.users SET pin = extensions.crypt('Sw!Pulse47', extensions.gen_salt('bf')), email = 'jstephens@softwavetrt.com' WHERE name = 'John';
UPDATE public.users SET pin = extensions.crypt('Sw@Wave63', extensions.gen_salt('bf')), email = 'kcarvotta@softwavetrt.com' WHERE name = 'Kevin';
UPDATE public.users SET pin = extensions.crypt('Sw#Service19', extensions.gen_salt('bf')), email = 'msmith@softwavetrt.com' WHERE name = 'Magen';
UPDATE public.users SET pin = extensions.crypt('Sw!Ops52', extensions.gen_salt('bf')), email = 'nle@softwavetrt.com' WHERE name = 'Nick';
UPDATE public.users SET pin = extensions.crypt('Sw@Bench76', extensions.gen_salt('bf')), email = 'randrews@softwavetrt.com' WHERE name = 'Robert';
UPDATE public.users SET pin = extensions.crypt('Sw!Refurb89', extensions.gen_salt('bf')), email = 'tlathery@softwavetrt.com' WHERE name = 'Taylor';
UPDATE public.users SET pin = extensions.crypt('Sw@Charge42', extensions.gen_salt('bf')), email = 'tstanton@softwavetrt.com' WHERE name = 'Terrance';
UPDATE public.users SET pin = extensions.crypt('Sw!Dock64', extensions.gen_salt('bf')), email = 'pwilliams@softwavetrt.com' WHERE name = 'Perry';
UPDATE public.users SET pin = extensions.crypt('Sw#Repair28', extensions.gen_salt('bf')), email = 'llash@softwavetrt.com' WHERE name = 'Leithan';

INSERT INTO public.users (user_id, name, initials, role, active, pin, email, color_index, can_room_qc, can_final_qc, can_stage_ship)
VALUES (
  gen_random_uuid(), 'Shaun', 'SH', 'cs', TRUE,
  extensions.crypt('Sw#Cycle34', extensions.gen_salt('bf')),
  'sonuorah@softwavetrt.com', 15, FALSE, FALSE, FALSE
);
