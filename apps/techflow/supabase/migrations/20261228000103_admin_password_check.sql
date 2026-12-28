-- Migration 103: every admin action checks the admin's password in the database (security review 2026-12-28).
-- Covers admin_set_user_pin, admin_upsert_user and the three view-only account functions.
-- After: all five go through _admin_password_ok (below): active admin + right password (the admin's own, or this computer's sign-in
--   password, the same two the Team screen accepts), wrong guesses counted, 10 in 10 minutes locks that admin for a while.
--   Nothing changes for an admin using the Team screen. A wrong password changes nothing (and is counted).
-- The old _viewer_admin_check is no longer used; the REVOKE at the end only makes sure it stays uncallable directly (it already was).
-- The developer address in is_softwavetrt_user() is NOT touched (Tobiloba, 2026-12-28).
-- Proven first in a rolled-back transaction: tools/tests/db_test_admin_password.js. Rollback: 20261228000103_admin_password_check_ROLLBACK.sql

-- One check for every admin action: the admin must be an active admin AND the password typed must be right.
-- It accepts the same two passwords the Team screen already accepts (confirmAdminPin): the admin's own TechFlow password,
-- or the password of the account this computer is signed in with. A wrong password is COUNTED (pin_attempts, shared with the
-- name-picker check) and after 10 wrong tries in 10 minutes for that admin nothing is accepted for a while.
-- A wrong password returns false instead of raising an error: an error would undo the count. The callers then change nothing.
-- The Team screen checks the password itself before it calls, so a real admin never reaches the false path.
CREATE OR REPLACE FUNCTION public._admin_password_ok(p_admin_id uuid, p_password text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE a_role text; a_hash text; recent int; ok boolean := false;
BEGIN
  IF NOT public.is_softwavetrt_user() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  SELECT role, pin INTO a_role, a_hash FROM public.users WHERE user_id = p_admin_id AND active = TRUE;
  IF a_role IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'Not authorized'; END IF;
  SELECT count(*) INTO recent FROM public.pin_attempts WHERE user_id = p_admin_id AND attempted_at > now() - interval '10 minutes';
  IF recent >= 10 THEN RAISE EXCEPTION 'Too many wrong passwords. Wait 10 minutes and try again.'; END IF;
  IF coalesce(p_password, '') <> '' THEN
    IF a_hash IS NOT NULL AND a_hash = extensions.crypt(p_password, a_hash) THEN ok := true; END IF;
    IF NOT ok AND auth.uid() IS NOT NULL THEN
      SELECT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = auth.uid() AND coalesce(u.encrypted_password, '') <> ''
                     AND u.encrypted_password = extensions.crypt(p_password, u.encrypted_password)) INTO ok;
    END IF;
  END IF;
  IF NOT ok THEN
    INSERT INTO public.pin_attempts (user_id) VALUES (p_admin_id);
    DELETE FROM public.pin_attempts WHERE attempted_at < now() - interval '1 day';
  END IF;
  RETURN ok;
END $function$;
REVOKE ALL ON FUNCTION public._admin_password_ok(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_user_pin(p_admin_id uuid, p_admin_pin text, p_target_id uuid, p_new_pin text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  admin_role TEXT;
BEGIN
  IF NOT public._admin_password_ok(p_admin_id, p_admin_pin) THEN RETURN; END IF;
  UPDATE users SET pin = extensions.crypt(p_new_pin, extensions.gen_salt('bf')) WHERE user_id = p_target_id;
END;
$function$;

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
  IF NOT public._admin_password_ok(p_admin_id, p_admin_pin) THEN RETURN NULL; END IF;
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

CREATE OR REPLACE FUNCTION public.admin_create_viewer(p_admin_id uuid, p_admin_pin text, p_email text, p_name text, p_role text, p_password text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE v_email text := lower(trim(coalesce(p_email, ''))); v_auth uuid := gen_random_uuid(); v_user uuid;
BEGIN
  IF NOT public._admin_password_ok(p_admin_id, p_admin_pin) THEN RETURN NULL; END IF;
  IF v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN RAISE EXCEPTION 'Enter a valid email address'; END IF;
  IF v_email LIKE '%@softwavetrt.com' THEN RAISE EXCEPTION 'Staff sign in the normal way. View-only accounts are for outside email addresses.'; END IF;
  IF coalesce(trim(p_name), '') = '' THEN RAISE EXCEPTION 'Name required'; END IF;
  IF p_role NOT IN ('admin','tech','billing','cs') THEN RAISE EXCEPTION 'Unknown role'; END IF;
  IF length(coalesce(p_password, '')) < 8 THEN RAISE EXCEPTION 'Password must be at least 8 characters'; END IF;
  IF EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = v_email) OR EXISTS (SELECT 1 FROM public.external_viewers WHERE email = v_email) THEN
    RAISE EXCEPTION 'That email already has an account';
  END IF;

  INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
                          created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change,
                          email_change_token_current, reauthentication_token, phone_change, phone_change_token)
  VALUES ('00000000-0000-0000-0000-000000000000', v_auth, 'authenticated', 'authenticated', v_email,
          extensions.crypt(p_password, extensions.gen_salt('bf', 10)), now(),
          '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '', '', '', '', '');
  INSERT INTO auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  VALUES (gen_random_uuid(), v_auth::text, v_auth,
          jsonb_build_object('sub', v_auth::text, 'email', v_email, 'email_verified', true, 'phone_verified', false), 'email', now(), now(), now());

  INSERT INTO public.users (name, initials, role, active, can_room_qc, can_final_qc, view_only, can_triage_ready_queue, can_stage_ship, email, auth_user_id)
  VALUES (trim(p_name), upper(left(trim(p_name), 2)), p_role, TRUE, FALSE, FALSE, TRUE, FALSE, FALSE, v_email, v_auth)
  RETURNING user_id INTO v_user;
  INSERT INTO public.external_viewers (email, user_id, auth_user_id, created_by) VALUES (v_email, v_user, v_auth, p_admin_id);
  RETURN v_user;
END $function$;

CREATE OR REPLACE FUNCTION public.admin_set_viewer_active(p_admin_id uuid, p_admin_pin text, p_email text, p_active boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE v_email text := lower(trim(coalesce(p_email, '')));
BEGIN
  IF NOT public._admin_password_ok(p_admin_id, p_admin_pin) THEN RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.external_viewers WHERE email = v_email) THEN RAISE EXCEPTION 'No such view-only account'; END IF;
  UPDATE public.external_viewers SET active = p_active WHERE email = v_email;
  UPDATE public.users SET active = p_active WHERE email = v_email AND view_only;
  UPDATE auth.users SET banned_until = CASE WHEN p_active THEN NULL ELSE now() + interval '100 years' END, updated_at = now()
   WHERE lower(email) = v_email;
END $function$;

CREATE OR REPLACE FUNCTION public.admin_set_viewer_password(p_admin_id uuid, p_admin_pin text, p_email text, p_password text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE v_email text := lower(trim(coalesce(p_email, '')));
BEGIN
  IF NOT public._admin_password_ok(p_admin_id, p_admin_pin) THEN RETURN; END IF;
  IF length(coalesce(p_password, '')) < 8 THEN RAISE EXCEPTION 'Password must be at least 8 characters'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.external_viewers WHERE email = v_email) THEN RAISE EXCEPTION 'No such view-only account'; END IF;
  UPDATE auth.users SET encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10)), updated_at = now()
   WHERE lower(email) = v_email;
END $function$;

REVOKE ALL ON FUNCTION public._viewer_admin_check(uuid, text) FROM PUBLIC, anon, authenticated;

-- The red-highlight table (migration 99, made after migration 94 took write rights from the signed-out role) still had them. Its row-level
-- security already refused them; this removes the rights themselves.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.row_highlights FROM anon;
