-- TechFlow — Universal PIN Synchronization (9521)
-- Resets every user's bcrypt-hashed PIN to '9521' per the shared-device
-- workstation auth model. Supabase Auth + RLS remains the real security
-- boundary; PINs are attribution-only. Re-runnable (UPDATE, not INSERT).

UPDATE users
SET pin = crypt('9521', gen_salt('bf'))
WHERE active = TRUE;
