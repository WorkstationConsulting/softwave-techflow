-- 94: security hardening (2026-11-14 audit). Every part is written so the app keeps working exactly as before for signed-in staff:
--   A  the user-management and password functions refuse anyone who is not company staff (a signed-out caller, or an outside view-only account), and the signed-out role loses the right to run them;
--      the unused older copy of admin_upsert_user (10 parameters, never called by the app) is removed.
--   B  check_tech_pin stops answering after 10 wrong tries for a person within 10 minutes (a correct password clears the count).
--   C  password hashes are no longer readable by staff logins: SELECT on public.users becomes column by column, every column except pin. The app already asks for named columns.
--   D  the stored billing-sync secret and sheet link (a removed feature) are blanked.
--   E  current_stock_state runs with the caller's own permissions instead of the owner's.
--   F  rights nobody needs are taken away: TRUNCATE / TRIGGER / REFERENCES for the app roles, and write rights for the signed-out role.
-- Proven first inside a transaction that was rolled back (tools/tests/db_test_security_hardening.js). Rollback: 20261114000094_security_hardening_ROLLBACK.sql

-- A. user management and password functions
CREATE OR REPLACE FUNCTION public.admin_upsert_user(p_admin_id uuid, p_admin_pin text, p_target_id uuid, p_name text, p_role text, p_active boolean, p_can_room_qc boolean, p_can_final_qc boolean, p_view_only boolean DEFAULT false, p_can_triage_ready_queue boolean DEFAULT false, p_can_stage_ship boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  admin_role TEXT;
  new_id UUID;
BEGIN
  IF NOT public.is_softwavetrt_user() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  SELECT role INTO admin_role FROM users WHERE user_id = p_admin_id AND active = TRUE;
  IF admin_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_target_id IS NULL THEN
    INSERT INTO users (name, initials, role, active, can_room_qc, can_final_qc, view_only, can_triage_ready_queue, can_stage_ship)
    VALUES (p_name, upper(left(p_name,2)), p_role, TRUE, p_can_room_qc, p_can_final_qc, p_view_only, p_can_triage_ready_queue, p_can_stage_ship)
    RETURNING user_id INTO new_id;
  ELSE
    UPDATE users SET name=p_name, initials=upper(left(p_name,2)), role=p_role, active=p_active,
      can_room_qc=p_can_room_qc, can_final_qc=p_can_final_qc, view_only=p_view_only,
      can_triage_ready_queue=p_can_triage_ready_queue, can_stage_ship=p_can_stage_ship
    WHERE user_id = p_target_id;
    new_id := p_target_id;
  END IF;
  RETURN new_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_user_pin(p_admin_id uuid, p_admin_pin text, p_target_id uuid, p_new_pin text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  admin_role TEXT;
BEGIN
  IF NOT public.is_softwavetrt_user() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  SELECT role INTO admin_role FROM users WHERE user_id = p_admin_id AND active = TRUE;
  IF admin_role IS DISTINCT FROM 'admin' THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  UPDATE users SET pin = extensions.crypt(p_new_pin, extensions.gen_salt('bf')) WHERE user_id = p_target_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.increment_refurb_count(p_applicator_type text, p_applicator_serial text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_count INTEGER;
  v_since TIMESTAMPTZ;
BEGIN
  IF NOT public.is_softwavetrt_user() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM recharge_applicator_counters
    WHERE applicator_type = p_applicator_type AND applicator_serial = p_applicator_serial
  ) THEN
    SELECT COUNT(*), MIN(generated_at) INTO v_count, v_since
    FROM recharge_generations
    WHERE applicator_type = p_applicator_type AND applicator_serial = p_applicator_serial;

    INSERT INTO recharge_applicator_counters
      (applicator_type, applicator_serial, refurb_count, first_generated_at, updated_at)
    VALUES (p_applicator_type, p_applicator_serial, v_count, COALESCE(v_since, NOW()), NOW());
  END IF;

  UPDATE recharge_applicator_counters
    SET refurb_count = refurb_count + 1, updated_at = NOW()
    WHERE applicator_type = p_applicator_type AND applicator_serial = p_applicator_serial
    RETURNING refurb_count, first_generated_at INTO v_count, v_since;

  RETURN jsonb_build_object('count', v_count, 'since', v_since);
END;
$function$;

DROP FUNCTION IF EXISTS public.admin_upsert_user(uuid,text,uuid,text,text,boolean,boolean,boolean,boolean,boolean);
REVOKE EXECUTE ON FUNCTION public.admin_upsert_user(uuid,text,uuid,text,text,boolean,boolean,boolean,boolean,boolean,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_upsert_user(uuid,text,uuid,text,text,boolean,boolean,boolean,boolean,boolean,boolean) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.admin_set_user_pin(uuid,text,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_pin(uuid,text,uuid,text) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.increment_refurb_count(text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.increment_refurb_count(text,text) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.check_tech_pin(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_tech_pin(uuid,text) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.admin_create_viewer(uuid,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_viewer(uuid,text,text,text,text,text) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.admin_set_viewer_password(uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_viewer_password(uuid,text,text,text) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.admin_set_viewer_active(uuid,text,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_viewer_active(uuid,text,text,boolean) TO authenticated, service_role;

-- B. password check with a limit on wrong tries
CREATE TABLE IF NOT EXISTS public.pin_attempts (
  attempt_id   bigserial PRIMARY KEY,
  user_id      uuid NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pin_attempts_user_time_idx ON public.pin_attempts (user_id, attempted_at);
ALTER TABLE public.pin_attempts ENABLE ROW LEVEL SECURITY;   -- no policy: only the function below (it runs as the owner) can touch it
REVOKE ALL ON public.pin_attempts FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.check_tech_pin(p_user_id uuid, p_pin text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE stored TEXT; ok BOOLEAN; recent INTEGER;
BEGIN
  IF NOT public.is_softwavetrt_user() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  SELECT count(*) INTO recent FROM public.pin_attempts WHERE user_id = p_user_id AND attempted_at > now() - interval '10 minutes';
  IF recent >= 10 THEN RETURN FALSE; END IF;
  SELECT pin INTO stored FROM public.users WHERE user_id = p_user_id AND active = TRUE;
  IF stored IS NULL THEN RETURN FALSE; END IF;
  ok := (stored = extensions.crypt(p_pin, stored));
  IF ok THEN
    DELETE FROM public.pin_attempts WHERE user_id = p_user_id;
  ELSE
    INSERT INTO public.pin_attempts (user_id) VALUES (p_user_id);
    DELETE FROM public.pin_attempts WHERE attempted_at < now() - interval '1 day';
  END IF;
  RETURN ok;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.check_tech_pin(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_tech_pin(uuid,text) TO authenticated, service_role;

-- C. password hashes are not readable by the app roles (column by column, everything except pin)
REVOKE SELECT ON public.users FROM anon, authenticated;
GRANT SELECT (user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only, email, auth_user_id, legacy_code, created_at, deactivated_at, deactivated_by) ON public.users TO anon, authenticated;

-- D. the removed billing-sync feature: blank the stored secret and sheet link
UPDATE public.billing_sync_config SET shared_secret = NULL, webhook_url = NULL;

-- E. the stock view uses the caller's permissions
ALTER VIEW public.current_stock_state SET (security_invoker = true);

-- F. rights nobody needs
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r','v','m','p') LOOP
    EXECUTE format('REVOKE TRUNCATE, TRIGGER, REFERENCES ON public.%I FROM anon, authenticated', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON public.%I FROM anon', t);
  END LOOP;
END $$;
