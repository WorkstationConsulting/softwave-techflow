-- Rolls back 20260701000084. Restores the ORIGINAL billing function exactly as it was live before, and migration 83's own
-- versions of the functions 84 replaced. Run this BEFORE the 83 rollback. Touches nothing that existed before 83 except
-- the two triggers and the billing function it changed, which it puts back.
DROP TRIGGER IF EXISTS trg_auto_billing_service_done ON public.service_requests;
DROP TRIGGER IF EXISTS trg_service_gate ON public.service_requests;
DROP TRIGGER IF EXISTS trg_obligation_clinic ON public.replacement_obligations;
DROP FUNCTION IF EXISTS public.auto_create_billing_on_service_done();
DROP FUNCTION IF EXISTS public.service_gate();
DROP FUNCTION IF EXISTS public.obligation_set_clinic();

-- the live billing function, as it was before 84
CREATE OR REPLACE FUNCTION public.auto_create_billing()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  sr service_requests%ROWTYPE;
  cust customers%ROWTYPE;
  tech_name TEXT;
  b_type TEXT;
BEGIN
  IF NEW.is_final_pass = TRUE AND (TG_OP = 'INSERT' OR OLD.is_final_pass = FALSE) THEN
    SELECT * INTO sr FROM service_requests WHERE request_id = NEW.request_id;
    SELECT * INTO cust FROM customers WHERE swid = sr.swid;
    SELECT name INTO tech_name FROM users WHERE user_id = sr.technician;
    b_type := CASE
      WHEN sr.clinic_name = 'TRT Stock' THEN 'TRT_STOCK_SERVICE'
      WHEN sr.work_done IN ('REPLACEMENT','REPAIR-REPLACEMENT','REPLACEMENT FOR APP NOT HERE') THEN 'CUSTOMER_REPLACEMENT'
      WHEN sr.work_done = 'UPGRADE TO' THEN 'CUSTOMER_UPGRADE'
      WHEN sr.work_done = 'NEW APP' THEN 'CUSTOMER_NEW_APP'
      ELSE 'CUSTOMER_SERVICE'
    END;
    INSERT INTO billing_entries (
      request_id, swid, customer_id_stacey, clinic_name, doctor_name,
      app_type, app_sn, work_done, replacement_sn,
      customer_reported_shock, actual_shock_count, parts_replaced,
      tech_notes, technician, cartridges_sent, cartridge_notes,
      billing_created_by, billing_status, final_qc_status, billing_type
    ) VALUES (
      sr.request_id, sr.swid, cust.customer_id_stacey, sr.clinic_name, sr.doctor_name,
      sr.app_type, sr.app_sn, sr.work_done, sr.replacement_sn,
      sr.customer_reported_shock, sr.actual_shock_count, sr.parts_replaced,
      sr.tech_notes, tech_name, COALESCE(sr.cartridges_sent,'0'), sr.cartridge_notes,
      NEW.performed_by, 'READY', 'PASSED', b_type
    ) ON CONFLICT (request_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$function$;

-- migration 83's versions of the three functions 84 replaced
CREATE OR REPLACE FUNCTION public._require(p_actor uuid, p_cap text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE u record; ok boolean;
BEGIN
  IF p_actor IS NULL THEN PERFORM public._rp_fail('RP403', 'who is doing this must be recorded'); END IF;
  SELECT role, active, view_only, can_final_qc, can_room_qc, can_stage_ship INTO u FROM public.users WHERE user_id = p_actor;
  IF NOT FOUND OR NOT COALESCE(u.active, false) THEN PERFORM public._rp_fail('RP403', 'that user is not active'); END IF;
  IF COALESCE(u.view_only, false) THEN PERFORM public._rp_fail('RP403', 'a view-only user cannot change records'); END IF;
  ok := CASE p_cap
          WHEN 'work'   THEN u.role IN ('admin','tech','billing')
          WHEN 'qc'     THEN u.role = 'admin' OR COALESCE(u.can_final_qc, false) OR COALESCE(u.can_room_qc, false)
          WHEN 'ship'   THEN u.role = 'admin' OR COALESCE(u.can_stage_ship, false)
          WHEN 'manage' THEN u.role IN ('admin','billing')
          WHEN 'admin'  THEN u.role = 'admin'
          ELSE false END;
  IF NOT ok THEN PERFORM public._rp_fail('RP403', 'your account is not allowed to do this (' || p_cap || ')'); END IF;
END $$;
CREATE OR REPLACE FUNCTION public.qc_request_cycle(
  p_key text, p_sn text, p_purpose text DEFAULT 'REPLACEMENT_OUTGOING', p_obligation_id uuid DEFAULT NULL,
  p_request_id text DEFAULT NULL, p_es_applicability text DEFAULT 'UNRESOLVED', p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; v_sn text := public._sn(p_sn); c public.qc_cycles; st public.serial_current_state; v_res jsonb;
BEGIN
  PERFORM public._require(p_actor, 'work');
  v_hash := md5(concat_ws('|', v_sn, p_purpose, p_obligation_id, p_request_id, p_es_applicability));
  v_replay := public._receipt_replay(p_key, 'qc_request_cycle', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_sn IS NULL THEN PERFORM public._rp_fail('RP422', 'a serial is required: a test belongs to a physical unit'); END IF;
  PERFORM public._serial_lock(v_sn);
  SELECT * INTO c FROM public.qc_cycles WHERE app_sn = v_sn AND purpose = p_purpose AND status IN ('PENDING','IN_PROGRESS');
  IF FOUND THEN
    v_res := jsonb_build_object('ok', true, 'existing', true, 'cycle_id', c.id, 'status', c.status, 'service_version', c.service_version);
    RETURN public._receipt_save(p_key, 'qc_request_cycle', v_hash, v_res, p_actor);
  END IF;
  INSERT INTO public.qc_cycles(app_sn, request_id, obligation_id, purpose, service_version, es_applicability, requested_by)
  VALUES (v_sn, p_request_id, p_obligation_id, p_purpose, public._service_version(v_sn), p_es_applicability, p_actor)
  RETURNING * INTO c;
  SELECT * INTO st FROM public.serial_current_state WHERE app_sn = v_sn;
  IF COALESCE(st.readiness, 'UNKNOWN') NOT IN ('HOLD','RETIRED') THEN
    PERFORM public._append_event(v_sn, 'READINESS_SET', p_actor, p_readiness => 'QC_REQUIRED', p_obligation => p_obligation_id,
                                 p_reason => 'QC_REQUESTED', p_command => p_key);
  END IF;
  v_res := jsonb_build_object('ok', true, 'existing', false, 'cycle_id', c.id, 'status', c.status, 'service_version', c.service_version);
  RETURN public._receipt_save(p_key, 'qc_request_cycle', v_hash, v_res, p_actor);
END $$;
CREATE OR REPLACE FUNCTION public.serial_timeline(p_sn text)
RETURNS TABLE(serial_seq integer, occurred_at timestamptz, recorded_at timestamptz, event_type text, from_location text, to_location text,
              assignment_type text, assigned_clinic text, source_clinic text, readiness text, request_id text, obligation_id uuid,
              reason_code text, notes text, is_corrected boolean, correction_of uuid, legacy_source text)
LANGUAGE sql STABLE AS $$
  SELECT e.serial_seq, e.occurred_at, e.recorded_at, e.event_type, e.from_location, e.to_location, e.assignment_type, e.assigned_clinic,
         e.source_clinic, e.readiness, e.request_id, e.obligation_id, e.reason_code, e.notes,
         EXISTS (SELECT 1 FROM public.serial_events c WHERE c.correction_of = e.id), e.correction_of, e.legacy_source
    FROM public.serial_events e WHERE e.app_sn = public._sn(p_sn) ORDER BY e.serial_seq DESC
$$;

DROP FUNCTION IF EXISTS public.shadow_summary();
DROP FUNCTION IF EXISTS public.shadow_differences();
DROP FUNCTION IF EXISTS public.quarantine_resolve(text, uuid, text, text, text, uuid);
DROP FUNCTION IF EXISTS public.ledger_session_start(uuid, text);
DROP FUNCTION IF EXISTS public.resolve_clinic(text);
DROP FUNCTION IF EXISTS public.serial_canonical(text);
DROP FUNCTION IF EXISTS public._es_policy(text, text);
DROP FUNCTION IF EXISTS public._clinic_norm(text);
DROP FUNCTION IF EXISTS public._auth_uid();
DROP TABLE IF EXISTS public.ledger_sessions;
DROP TABLE IF EXISTS public.serial_aliases;
DROP TABLE IF EXISTS public.clinic_aliases;
DROP TABLE IF EXISTS public.qc_requirements;
DROP TABLE IF EXISTS public.service_gate_log;
DELETE FROM public.ledger_settings WHERE key IN ('billing_source', 'service_gate', 'verify_identity');
DROP FUNCTION IF EXISTS public._setting(text, text);
