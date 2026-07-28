-- Widens each worker's login secret from a bare 4-digit PIN to a real
-- alphanumeric password (lowercase first name + their old PIN digits, for
-- memorability during the transition). Pure math motivation: a 4-digit PIN
-- has only 10,000 possible values, so as the roster grows past ~20-30
-- people the odds of two people accidentally landing on the same PIN get
-- uncomfortably high (a real collision-math risk raised during pre-launch
-- review). A distinct-per-name password makes accidental collision
-- impossible outright, while staying as memorable as the PIN system it
-- replaces. check_tech_pin() needed no changes -- it's just a bcrypt
-- comparison against whatever string it's given, regardless of length.
--
-- Note on committing these: see the README's "Note on committing real
-- PINs" -- same accepted tradeoff as before (attribution-only, not the
-- real security boundary, which is Supabase Auth + RLS).
UPDATE users SET pin = extensions.crypt('magen1111', extensions.gen_salt('bf')) WHERE name = 'Magen';
UPDATE users SET pin = extensions.crypt('isaac2222', extensions.gen_salt('bf')) WHERE name = 'Isaac';
UPDATE users SET pin = extensions.crypt('terrance3333', extensions.gen_salt('bf')) WHERE name = 'Terrance';
UPDATE users SET pin = extensions.crypt('nick4444', extensions.gen_salt('bf')) WHERE name = 'Nick';
UPDATE users SET pin = extensions.crypt('robert5555', extensions.gen_salt('bf')) WHERE name = 'Robert';
UPDATE users SET pin = extensions.crypt('danny6666', extensions.gen_salt('bf')) WHERE name = 'Danny';
UPDATE users SET pin = extensions.crypt('taylor8888', extensions.gen_salt('bf')) WHERE name = 'Taylor';
UPDATE users SET pin = extensions.crypt('terence9999', extensions.gen_salt('bf')) WHERE name = 'Terence';
UPDATE users SET pin = extensions.crypt('leithan0000', extensions.gen_salt('bf')) WHERE name = 'Leithan';
UPDATE users SET pin = extensions.crypt('perry1212', extensions.gen_salt('bf')) WHERE name = 'Perry';
UPDATE users SET pin = extensions.crypt('alex3434', extensions.gen_salt('bf')) WHERE name = 'Alex';
UPDATE users SET pin = extensions.crypt('kevin1122', extensions.gen_salt('bf')) WHERE name = 'Kevin';
UPDATE users SET pin = extensions.crypt('aiden2233', extensions.gen_salt('bf')) WHERE name = 'Aiden';
UPDATE users SET pin = extensions.crypt('erica3344', extensions.gen_salt('bf')) WHERE name = 'Erica';
UPDATE users SET pin = extensions.crypt('john7777', extensions.gen_salt('bf')) WHERE name = 'John';
UPDATE users SET pin = extensions.crypt('michael8899', extensions.gen_salt('bf')) WHERE name = 'Michael';
