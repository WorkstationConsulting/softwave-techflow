-- Reverses the universal 9521 PIN (migration 25) -- each worker gets their
-- own distinct 4-digit PIN again, restoring real per-person attribution.
-- Reuses the original seed values (see docs/GOLIVE_GUIDE.md Step 4) for
-- staff who were on that original roster; two staff added since then
-- (John, Michael) get new codes that don't collide with anyone else's.
--
-- Note on committing these: see the README's "Note on committing real
-- PINs" -- bcrypt hashing a 4-digit PIN doesn't meaningfully resist brute
-- force given only 10,000 possible values, but PINs are attribution-only
-- here (Supabase Auth + RLS is the real security boundary), so this is
-- the same accepted tradeoff already made for the original seed file.
UPDATE users SET pin = extensions.crypt('1111', extensions.gen_salt('bf')) WHERE name = 'Magen';
UPDATE users SET pin = extensions.crypt('2222', extensions.gen_salt('bf')) WHERE name = 'Isaac';
UPDATE users SET pin = extensions.crypt('3333', extensions.gen_salt('bf')) WHERE name = 'Terrance';
UPDATE users SET pin = extensions.crypt('4444', extensions.gen_salt('bf')) WHERE name = 'Nick';
UPDATE users SET pin = extensions.crypt('5555', extensions.gen_salt('bf')) WHERE name = 'Robert';
UPDATE users SET pin = extensions.crypt('6666', extensions.gen_salt('bf')) WHERE name = 'Danny';
UPDATE users SET pin = extensions.crypt('8888', extensions.gen_salt('bf')) WHERE name = 'Taylor';
UPDATE users SET pin = extensions.crypt('9999', extensions.gen_salt('bf')) WHERE name = 'Terence';
UPDATE users SET pin = extensions.crypt('0000', extensions.gen_salt('bf')) WHERE name = 'Leithan';
UPDATE users SET pin = extensions.crypt('1212', extensions.gen_salt('bf')) WHERE name = 'Perry';
UPDATE users SET pin = extensions.crypt('3434', extensions.gen_salt('bf')) WHERE name = 'Alex';
UPDATE users SET pin = extensions.crypt('1122', extensions.gen_salt('bf')) WHERE name = 'Kevin';
UPDATE users SET pin = extensions.crypt('2233', extensions.gen_salt('bf')) WHERE name = 'Aiden';
UPDATE users SET pin = extensions.crypt('3344', extensions.gen_salt('bf')) WHERE name = 'Erica';
UPDATE users SET pin = extensions.crypt('7777', extensions.gen_salt('bf')) WHERE name = 'John';
UPDATE users SET pin = extensions.crypt('8899', extensions.gen_salt('bf')) WHERE name = 'Michael';
