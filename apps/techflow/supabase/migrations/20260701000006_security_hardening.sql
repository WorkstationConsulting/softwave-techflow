-- ══ SECURITY HARDENING PASS ═══════════════════════════════════════════════
-- Fixes 4 verified findings from a full security audit, done before real
-- company use begins (a 6-month evaluation period):
--
-- 1. check_tech_pin was callable by `anon` — the unauthenticated public
--    internet, via just the public anon key. Supabase grants new functions
--    to `anon`/`authenticated` via default privileges on the public schema
--    (separate from generic Postgres PUBLIC), so a plain
--    "REVOKE ... FROM PUBLIC" does NOT close this — you must also revoke
--    from `anon` explicitly. Verified this the hard way: our first attempt
--    at this fix looked right and didn't work.
-- 2. admin_set_user_pin had the same anon-callable gap — worse, since it let
--    the caller silently overwrite ANY user's PIN with zero authentication.
-- 3. users table RLS was "any authenticated device can write anything" — any
--    signed-in tech could grant themselves admin via the REST API directly,
--    completely bypassing the UI.
-- 4. billing_write policy depended on auth_user_id being linked to a real
--    Supabase Auth account (a manual step from docs/GOLIVE_GUIDE.md Step 8
--    that had never been done for any of the 15 real users — verified 0/15
--    linked). The auto_create_billing trigger's own INSERT was therefore
--    being rejected by RLS for every real (non-service-role) session,
--    silently failing Final QC passes end-to-end. This never showed up in
--    testing because all testing ran through the Management API, which uses
--    service-role privileges and bypasses RLS entirely.

-- ── 1 & 2: close the anon holes ─────────────────────────────────────────
REVOKE EXECUTE ON FUNCTION check_tech_pin(UUID, TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION check_tech_pin(UUID, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION check_tech_pin(UUID, TEXT) TO authenticated;

DROP FUNCTION IF EXISTS admin_set_user_pin(UUID, TEXT);

-- ── Rebuilt user-admin RPCs: every call re-verifies the CALLING admin's own
-- PIN fresh, server-side. This is necessary (not just nice-to-have) because
-- of the shared-device model: auth.uid() reflects whichever account did
-- SSO/magic-link on that workstation, not which PIN is currently selected —
-- so there's no other reliable way to prove "the person clicking Save is
-- really an active admin" at the database level.
CREATE OR REPLACE FUNCTION admin_set_user_pin(p_admin_id UUID, p_admin_pin TEXT, p_target_id UUID, p_new_pin TEXT)
RETURNS VOID AS $$
DECLARE
  admin_role TEXT;
  admin_pin_hash TEXT;
BEGIN
  SELECT role, pin INTO admin_role, admin_pin_hash FROM users WHERE user_id = p_admin_id AND active = TRUE;
  IF admin_role IS DISTINCT FROM 'admin' OR admin_pin_hash IS NULL
     OR admin_pin_hash <> extensions.crypt(p_admin_pin, admin_pin_hash) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  UPDATE users SET pin = extensions.crypt(p_new_pin, extensions.gen_salt('bf')) WHERE user_id = p_target_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;
REVOKE ALL ON FUNCTION admin_set_user_pin(UUID, TEXT, UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_set_user_pin(UUID, TEXT, UUID, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION admin_set_user_pin(UUID, TEXT, UUID, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION admin_upsert_user(
  p_admin_id UUID, p_admin_pin TEXT, p_target_id UUID,
  p_name TEXT, p_role TEXT, p_active BOOLEAN, p_can_room_qc BOOLEAN, p_can_final_qc BOOLEAN
) RETURNS UUID AS $$
DECLARE
  admin_role TEXT;
  admin_pin_hash TEXT;
  new_id UUID;
BEGIN
  SELECT role, pin INTO admin_role, admin_pin_hash FROM users WHERE user_id = p_admin_id AND active = TRUE;
  IF admin_role IS DISTINCT FROM 'admin' OR admin_pin_hash IS NULL
     OR admin_pin_hash <> extensions.crypt(p_admin_pin, admin_pin_hash) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_target_id IS NULL THEN
    INSERT INTO users (name, initials, role, active, can_room_qc, can_final_qc)
    VALUES (p_name, upper(left(p_name,2)), p_role, TRUE, p_can_room_qc, p_can_final_qc)
    RETURNING user_id INTO new_id;
  ELSE
    UPDATE users SET name=p_name, initials=upper(left(p_name,2)), role=p_role, active=p_active,
      can_room_qc=p_can_room_qc, can_final_qc=p_can_final_qc
    WHERE user_id = p_target_id;
    new_id := p_target_id;
  END IF;
  RETURN new_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;
REVOKE ALL ON FUNCTION admin_upsert_user(UUID,TEXT,UUID,TEXT,TEXT,BOOLEAN,BOOLEAN,BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_upsert_user(UUID,TEXT,UUID,TEXT,TEXT,BOOLEAN,BOOLEAN,BOOLEAN) FROM anon;
GRANT EXECUTE ON FUNCTION admin_upsert_user(UUID,TEXT,UUID,TEXT,TEXT,BOOLEAN,BOOLEAN,BOOLEAN) TO authenticated;

-- ── 3: users table is read-only via RLS now — the only way to create/edit/
-- deactivate a user is through the RPCs above, which re-verify an admin PIN.
DROP POLICY "authenticated_softwavetrt" ON users;
CREATE POLICY "users_select" ON users FOR SELECT USING (is_softwavetrt_user());

-- ── 4: make the billing-creation trigger unconditionally able to write,
-- regardless of the invoking session's own permissions (standard pattern for
-- triggers that must succeed independent of caller). Also replace the
-- broken role-gated policy with the same posture every other table uses —
-- role-based restriction on billing edits isn't achievable given the shared-
-- device auth model (see note above), so this aligns billing_entries with
-- how the rest of the app already works rather than leaving it silently
-- non-functional.
ALTER FUNCTION auto_create_billing() SECURITY DEFINER SET search_path = public, extensions;
DROP POLICY "billing_write" ON billing_entries;
CREATE POLICY "authenticated_softwavetrt" ON billing_entries FOR ALL USING (is_softwavetrt_user());
