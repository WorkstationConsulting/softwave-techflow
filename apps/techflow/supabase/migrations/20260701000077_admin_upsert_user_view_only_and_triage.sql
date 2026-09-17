-- Bug fix (2026-09-17, found during a full backend/database safety
-- review, not client-reported): "users table is read-only via RLS now
-- -- the only way to create/edit/deactivate a user is through the RPCs
-- above, which re-verify an admin PIN" (migration 6's own comment,
-- still true -- users has exactly one policy, SELECT only). But
-- saveUserAction() (the Team screen's Save button) has, since view_only
-- was added, ALSO done a DIRECT client-side
-- `sb.from('users').update({view_only})` for the one field that isn't
-- part of admin_upsert_user's signature -- and the same pattern was
-- just repeated for can_triage_ready_queue (migration 76). Both writes
-- go through the app's anon key, which is genuinely blocked by RLS with
-- no applicable UPDATE policy -- confirmed directly against the real
-- anon key: a PATCH to a real user row returns 200 with an EMPTY body
-- (0 rows matched/visible), not an error, so the client's own
-- `if (voErr) toast(...)` error-check never fires -- it silently
-- reports "Saved" while neither field has ever actually changed via
-- this screen. (Real, currently-live consequence: can_triage_ready_
-- queue can only be granted to someone else right now via a direct SQL
-- migration, the same workaround this file itself uses below to keep
-- working while this gets fixed -- the UI toggle Isaac asked for
-- specifically so the permission would be reassignable without a
-- developer has never actually worked.)
--
-- Fixed at the root, matching the established, correct pattern every
-- other sensitive field on this table already uses: routed through
-- admin_upsert_user (SECURITY DEFINER, still requires signing in as
-- the admin via Supabase Auth immediately before the call, per
-- migration 45) instead of a direct table write RLS was never going to
-- allow. Old 8-arg signature dropped outright (not left as a second
-- overload) since the client is updated to call the new one in the same
-- change -- no caller should ever reach the old one again.
DROP FUNCTION IF EXISTS public.admin_upsert_user(uuid, text, uuid, text, text, boolean, boolean, boolean);

CREATE OR REPLACE FUNCTION public.admin_upsert_user(
  p_admin_id uuid, p_admin_pin text, p_target_id uuid, p_name text,
  p_role text, p_active boolean, p_can_room_qc boolean, p_can_final_qc boolean,
  p_view_only boolean DEFAULT false, p_can_triage_ready_queue boolean DEFAULT false
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  admin_role TEXT;
  new_id UUID;
BEGIN
  SELECT role INTO admin_role FROM users WHERE user_id = p_admin_id AND active = TRUE;
  IF admin_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_target_id IS NULL THEN
    INSERT INTO users (name, initials, role, active, can_room_qc, can_final_qc, view_only, can_triage_ready_queue)
    VALUES (p_name, upper(left(p_name,2)), p_role, TRUE, p_can_room_qc, p_can_final_qc, p_view_only, p_can_triage_ready_queue)
    RETURNING user_id INTO new_id;
  ELSE
    UPDATE users SET name=p_name, initials=upper(left(p_name,2)), role=p_role, active=p_active,
      can_room_qc=p_can_room_qc, can_final_qc=p_can_final_qc, view_only=p_view_only, can_triage_ready_queue=p_can_triage_ready_queue
    WHERE user_id = p_target_id;
    new_id := p_target_id;
  END IF;
  RETURN new_id;
END;
$function$;

REVOKE ALL ON FUNCTION admin_upsert_user(uuid,text,uuid,text,text,boolean,boolean,boolean,boolean,boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION admin_upsert_user(uuid,text,uuid,text,text,boolean,boolean,boolean,boolean,boolean) FROM anon;
GRANT EXECUTE ON FUNCTION admin_upsert_user(uuid,text,uuid,text,text,boolean,boolean,boolean,boolean,boolean) TO authenticated;
