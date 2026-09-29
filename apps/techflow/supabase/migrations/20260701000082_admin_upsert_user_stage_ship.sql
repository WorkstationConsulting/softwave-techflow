-- URGENT, 2026-09-29. Perry left, the account was renamed, and confirming
-- shipments stopped working mid-shipping-day.
--
-- The rename was not the fault. The shipping role was never a role: eleven
-- separate checks in the front end compared the signed-in user's NAME to the
-- literal string 'Perry'. Rename the person, and they silently lose their job.
--
-- users.can_stage_ship already existed for exactly this, and was already loaded
-- into the app on every sign-in -- but nothing read it, and admin_upsert_user
-- had no parameter for it, so the Team Management screen could never set it.
-- That is the same failure the comment above p_can_triage_ready_queue in the
-- app already describes: a permission that exists in the table, but that no
-- admin can actually reach, so it only ever gets set by hand in SQL.
--
-- This adds the parameter so the toggle works from the screen. The front end
-- now reads can_stage_ship for every one of those eleven checks, so the job
-- follows whoever an admin ticks the box for.
--
-- Additive and safe: one new parameter with a DEFAULT, so every existing caller
-- keeps working unchanged. Same SECURITY DEFINER, same admin check, same
-- search_path. No column is added -- can_stage_ship is already on the table.
CREATE OR REPLACE FUNCTION public.admin_upsert_user(
  p_admin_id uuid,
  p_admin_pin text,
  p_target_id uuid,
  p_name text,
  p_role text,
  p_active boolean,
  p_can_room_qc boolean,
  p_can_final_qc boolean,
  p_view_only boolean DEFAULT false,
  p_can_triage_ready_queue boolean DEFAULT false,
  p_can_stage_ship boolean DEFAULT false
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
