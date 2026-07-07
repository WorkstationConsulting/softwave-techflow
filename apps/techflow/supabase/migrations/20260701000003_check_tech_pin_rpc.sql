-- Verifies a technician's 4-digit PIN server-side without ever exposing the
-- bcrypt hash to the client. Used for attribution only (shared-device model
-- -- the workstation authenticates once via SSO/magic link, satisfying RLS;
-- this just confirms "who is acting" for that already-authorized session).
--
-- SECURITY DEFINER + explicit search_path: pgcrypto's crypt()/gen_salt() live
-- in the `extensions` schema on Supabase by default, not `public`.
CREATE OR REPLACE FUNCTION check_tech_pin(p_user_id UUID, p_pin TEXT)
RETURNS BOOLEAN AS $$
DECLARE
  stored TEXT;
BEGIN
  SELECT pin INTO stored FROM users WHERE user_id = p_user_id AND active = TRUE;
  IF stored IS NULL THEN RETURN FALSE; END IF;
  RETURN stored = extensions.crypt(p_pin, stored);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

GRANT EXECUTE ON FUNCTION check_tech_pin(UUID, TEXT) TO anon, authenticated;
