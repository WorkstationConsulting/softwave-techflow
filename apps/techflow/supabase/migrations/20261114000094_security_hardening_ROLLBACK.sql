-- Rollback for migration 94. Restores the previous function bodies and rights (the pin_attempts table is dropped).
-- The blanked billing-sync secret and link cannot be restored (they were deliberately not stored here).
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

CREATE OR REPLACE FUNCTION public.admin_upsert_user(p_admin_id uuid, p_admin_pin text, p_target_id uuid, p_name text, p_role text, p_active boolean, p_can_room_qc boolean, p_can_final_qc boolean, p_view_only boolean DEFAULT false, p_can_triage_ready_queue boolean DEFAULT false)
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

CREATE OR REPLACE FUNCTION public.admin_set_user_pin(p_admin_id uuid, p_admin_pin text, p_target_id uuid, p_new_pin text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  admin_role TEXT;
BEGIN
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

CREATE OR REPLACE FUNCTION public.check_tech_pin(p_user_id uuid, p_pin text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$ DECLARE stored TEXT; BEGIN SELECT pin INTO stored FROM users WHERE user_id = p_user_id AND active = TRUE; IF stored IS NULL THEN RETURN FALSE; END IF; RETURN stored = extensions.crypt(p_pin, stored); END; $function$;

GRANT EXECUTE ON FUNCTION public.admin_upsert_user(uuid,text,uuid,text,text,boolean,boolean,boolean,boolean,boolean,boolean) TO PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_upsert_user(uuid,text,uuid,text,text,boolean,boolean,boolean,boolean,boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.admin_set_user_pin(uuid,text,uuid,text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.increment_refurb_count(text,text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.check_tech_pin(uuid,text) TO authenticated, service_role;
DROP TABLE IF EXISTS public.pin_attempts;
REVOKE SELECT (user_id, name, initials, role, active, can_room_qc, can_final_qc, can_stage_ship, can_triage_ready_queue, color_index, view_only, email, auth_user_id, legacy_code, created_at, deactivated_at, deactivated_by) ON public.users FROM anon, authenticated;
GRANT SELECT ON public.users TO anon, authenticated;
ALTER VIEW public.current_stock_state RESET (security_invoker);
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind IN ('r','v','m','p') LOOP
    EXECUTE format('GRANT TRUNCATE, TRIGGER, REFERENCES ON public.%I TO anon, authenticated', t);
    EXECUTE format('GRANT INSERT, UPDATE, DELETE ON public.%I TO anon', t);
  END LOOP;
END $$;
