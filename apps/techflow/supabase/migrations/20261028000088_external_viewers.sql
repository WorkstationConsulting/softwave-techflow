-- Migration 88: read-only accounts for people OUTSIDE the company (auditors, compliance reviewers).
-- Isaac 2026-10-27: they sign in with a normal email + a password the admin sets (no email link; Supabase limits emails per hour),
-- see the system, and can change nothing.
--
-- PURELY ADDITIVE. No existing table, policy, function or trigger is edited:
--   * staff access (is_softwavetrt_user() and every policy that uses it) is untouched;
--   * a viewer gets SELECT-only policies of their own (a viewer has no write policy anywhere, so every write is refused by the database,
--     not just hidden on screen);
--   * the users table (it holds password hashes) is NOT readable by a viewer; they get viewer_users(), which leaves the hash out;
--   * billing / accounting / config tables are NOT opened to viewers (billing_entries, accounting_activity, billing_sync_config,
--     audit_log_exports, command_receipts, outbox, migration_quarantine, legacy_map).
-- Rollback: 20261028000088_external_viewers_ROLLBACK.sql

CREATE TABLE IF NOT EXISTS public.external_viewers (
  email        text PRIMARY KEY CHECK (email = lower(email)),
  user_id      uuid NOT NULL,
  auth_user_id uuid NOT NULL,
  active       boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  created_by   uuid
);
ALTER TABLE public.external_viewers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS external_viewers_staff_read ON public.external_viewers;
CREATE POLICY external_viewers_staff_read ON public.external_viewers FOR SELECT USING (public.is_softwavetrt_user());
-- no insert/update/delete policy: rows change only through the admin_*_viewer functions below.

CREATE OR REPLACE FUNCTION public.is_external_viewer() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.external_viewers v WHERE v.active AND v.email = lower(auth.jwt() ->> 'email'))
$$;
REVOKE ALL ON FUNCTION public.is_external_viewer() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_external_viewer() TO authenticated;

-- SELECT-only policies for viewers, one per table.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'announcements','applicators','audit_log','backlog_snapshots','cartridge_shipments','clinic_replaced_stock','complaints',
    'correction_records','customers','ledger_settings','location_kinds','mts_events','priority_alerts','qc_attempts','qc_cycles',
    'qc_events','recharge_applicator_counters','recharge_generations','recharge_sheet_steps','recharge_sheets','repair_forms',
    'repair_parts','replacement_assignments','replacement_obligations','serial_events','serial_service_versions','service_requests',
    'shipment_items','shipments','stock_episodes','stock_records','ticket_comments','tickets','user_tab_access','void_records','work_types'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS external_viewer_read ON public.%I', t);
    EXECUTE format('CREATE POLICY external_viewer_read ON public.%I FOR SELECT TO authenticated USING (public.is_external_viewer())', t);
  END LOOP;
END $$;

-- the recharge-sheet files
DROP POLICY IF EXISTS external_viewer_storage_read ON storage.objects;
CREATE POLICY external_viewer_storage_read ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'recharge-sheets' AND public.is_external_viewer());

-- What a viewer's browser asks for instead of reading the users table: everyone's name and flags, never the password hash or email.
-- Returns nothing at all for anyone who is not an active viewer (so staff get an empty answer and the app carries on as before).
CREATE OR REPLACE FUNCTION public.viewer_users() RETURNS SETOF jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT to_jsonb(x) FROM (
    SELECT u.user_id, u.name, u.initials, u.role, u.active, u.can_room_qc, u.can_final_qc, u.can_stage_ship,
           u.can_triage_ready_queue, u.color_index, u.view_only,
           (u.user_id = (SELECT v.user_id FROM public.external_viewers v WHERE v.active AND v.email = lower(auth.jwt() ->> 'email'))) AS is_me
    FROM public.users u WHERE public.is_external_viewer()
  ) x
$$;
REVOKE ALL ON FUNCTION public.viewer_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.viewer_users() TO authenticated;

-- Admin-only management. Same check the other Team functions use: the calling admin's own password, verified here.
CREATE OR REPLACE FUNCTION public._viewer_admin_check(p_admin_id uuid, p_admin_pin text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE a_role text; a_hash text;
BEGIN
  IF NOT public.is_softwavetrt_user() THEN RAISE EXCEPTION 'Not authorized'; END IF;
  SELECT role, pin INTO a_role, a_hash FROM public.users WHERE user_id = p_admin_id AND active = TRUE;
  IF a_role IS DISTINCT FROM 'admin' OR a_hash IS NULL OR a_hash <> extensions.crypt(p_admin_pin, a_hash) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public._viewer_admin_check(uuid, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_create_viewer(p_admin_id uuid, p_admin_pin text, p_email text, p_name text, p_role text, p_password text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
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
END $$;
REVOKE ALL ON FUNCTION public.admin_create_viewer(uuid, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_viewer(uuid, text, text, text, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_viewer_password(p_admin_id uuid, p_admin_pin text, p_email text, p_password text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_email text := lower(trim(coalesce(p_email, '')));
BEGIN
  PERFORM public._viewer_admin_check(p_admin_id, p_admin_pin);
  IF length(coalesce(p_password, '')) < 8 THEN RAISE EXCEPTION 'Password must be at least 8 characters'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.external_viewers WHERE email = v_email) THEN RAISE EXCEPTION 'No such view-only account'; END IF;
  UPDATE auth.users SET encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10)), updated_at = now()
   WHERE lower(email) = v_email;
END $$;
REVOKE ALL ON FUNCTION public.admin_set_viewer_password(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_viewer_password(uuid, text, text, text) TO authenticated;

-- Turn a viewer off (or back on). Off = cannot sign in at all, and the data rules stop matching. Nothing is deleted.
CREATE OR REPLACE FUNCTION public.admin_set_viewer_active(p_admin_id uuid, p_admin_pin text, p_email text, p_active boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE v_email text := lower(trim(coalesce(p_email, '')));
BEGIN
  PERFORM public._viewer_admin_check(p_admin_id, p_admin_pin);
  IF NOT EXISTS (SELECT 1 FROM public.external_viewers WHERE email = v_email) THEN RAISE EXCEPTION 'No such view-only account'; END IF;
  UPDATE public.external_viewers SET active = p_active WHERE email = v_email;
  UPDATE public.users SET active = p_active WHERE email = v_email AND view_only;
  UPDATE auth.users SET banned_until = CASE WHEN p_active THEN NULL ELSE now() + interval '100 years' END, updated_at = now()
   WHERE lower(email) = v_email;
END $$;
REVOKE ALL ON FUNCTION public.admin_set_viewer_active(uuid, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_viewer_active(uuid, text, text, boolean) TO authenticated;
