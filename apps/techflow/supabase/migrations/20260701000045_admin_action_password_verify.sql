-- Client-requested (2026-08-17): swap the admin re-verification on
-- Team Management actions (add/edit/deactivate user, set PIN) from a
-- 4-digit PIN to the admin's real Supabase Auth account password.
-- That check now happens client-side via supabase-js's
-- signInWithPassword() (Supabase Auth itself is the source of truth for
-- "is this really the account's password") immediately before either of
-- these RPCs is called, so the PIN-hash comparison these two functions
-- used to do is dropped -- keeping it would mean requiring BOTH a
-- correct password AND a correct PIN, not the single-password flow
-- asked for. p_admin_pin stays in the signature (unused) rather than
-- changing both call sites' argument shape for no functional gain.
CREATE OR REPLACE FUNCTION public.admin_upsert_user(
  p_admin_id uuid, p_admin_pin text, p_target_id uuid, p_name text,
  p_role text, p_active boolean, p_can_room_qc boolean, p_can_final_qc boolean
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
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_user_pin(
  p_admin_id uuid, p_admin_pin text, p_target_id uuid, p_new_pin text
)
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
