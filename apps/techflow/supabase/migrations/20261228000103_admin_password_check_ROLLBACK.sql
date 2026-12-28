-- Rollback of migration 103: puts the five functions back as they were on 2026-12-28 (text read from the live database) and removes the new check.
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

CREATE OR REPLACE FUNCTION public.admin_create_viewer(p_admin_id uuid, p_admin_pin text, p_email text, p_name text, p_role text, p_password text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE v_email text := lower(trim(coalesce(p_email, ''))); v_auth uuid := gen_random_uuid(); v_user uuid;
BEGIN
  PERFORM public._viewer_admin_check(p_admin_id, p_admin_pin);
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
  PERFORM public._viewer_admin_check(p_admin_id, p_admin_pin);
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
  PERFORM public._viewer_admin_check(p_admin_id, p_admin_pin);
  IF length(coalesce(p_password, '')) < 8 THEN RAISE EXCEPTION 'Password must be at least 8 characters'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.external_viewers WHERE email = v_email) THEN RAISE EXCEPTION 'No such view-only account'; END IF;
  UPDATE auth.users SET encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10)), updated_at = now()
   WHERE lower(email) = v_email;
END $function$;

DROP FUNCTION IF EXISTS public._admin_password_ok(uuid, text);
GRANT INSERT, UPDATE, DELETE, TRUNCATE ON public.row_highlights TO anon;
