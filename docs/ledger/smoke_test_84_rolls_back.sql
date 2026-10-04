-- SAFE SMOKE TEST for migration 84. Uses made-up records (serials ZZ-SMOKE84-*), changes the switches only INSIDE this one
-- transaction, checks that each switch does what it says, and then ALWAYS cancels itself, so nothing is kept and no other
-- user ever sees any of it. The good result is a red error box that says:
--     SMOKE 84 PASSED - everything was rolled back
-- Any other message names the step that failed. Run it after migration 84.
DO $$
DECLARE a uuid; n int; st text; fs text; msg text;
BEGIN
  SELECT user_id INTO a FROM public.users WHERE role = 'admin' AND active AND NOT COALESCE(view_only, false) ORDER BY name LIMIT 1;
  IF a IS NULL THEN RAISE EXCEPTION 'SMOKE 84 FAILED: no active admin to act as'; END IF;
  INSERT INTO public.customers(swid, clinic_name) VALUES (910001, 'ZZ Smoke84 Clinic') ON CONFLICT (swid) DO NOTHING;
  INSERT INTO public.applicators(app_sn, app_type, series) VALUES ('ZZ-SMOKE84-1', 'Peizo', 'other'), ('ZZ-SMOKE84-2', 'Peizo', 'other'), ('ZZ-SMOKE84-3', 'Peizo', 'other'), ('ZZ-SMOKE84-4', 'Peizo', 'other');

  -- 1. default behaviour: nothing is created until Final QC passes
  UPDATE public.ledger_settings SET value = 'qc' WHERE key IN ('billing_source');
  INSERT INTO public.service_requests(request_id, swid, clinic_name, app_type, series, checked_in_by, status, work_done, app_sn, actual_shock_count, outgoing_shock_count, el_pos, ref_drive_110, ref_drive_1116)
    VALUES ('ZZ-S84-A', 910001, 'ZZ Smoke84 Clinic', 'Peizo', 'other', a, 'in_progress', 'REFURB', 'ZZ-SMOKE84-1', '1', '1', '1', '1', '1');
  UPDATE public.service_requests SET status = 'pending_final_qc', work_completed_at = now() WHERE request_id = 'ZZ-S84-A';
  SELECT count(*) INTO n FROM public.billing_entries WHERE request_id = 'ZZ-S84-A';
  IF n <> 0 THEN RAISE EXCEPTION 'SMOKE 84 FAILED: default mode created a billing line before Final QC'; END IF;
  INSERT INTO public.qc_events(request_id, qc_stage, result, performed_by, is_final_pass) VALUES ('ZZ-S84-A', 'final', 'pass', a, true);
  SELECT billing_status INTO st FROM public.billing_entries WHERE request_id = 'ZZ-S84-A';
  IF st IS DISTINCT FROM 'READY' THEN RAISE EXCEPTION 'SMOKE 84 FAILED: default mode did not bill at the Final QC pass (%)', st; END IF;

  -- 2. billing_source = service: recorded when the work is done, billable at the pass
  UPDATE public.ledger_settings SET value = 'service' WHERE key = 'billing_source';
  INSERT INTO public.service_requests(request_id, swid, clinic_name, app_type, series, checked_in_by, status, work_done, app_sn, actual_shock_count, outgoing_shock_count, el_pos, ref_drive_110, ref_drive_1116)
    VALUES ('ZZ-S84-B', 910001, 'ZZ Smoke84 Clinic', 'Peizo', 'other', a, 'in_progress', 'REFURB', 'ZZ-SMOKE84-2', '1', '1', '1', '1', '1');
  UPDATE public.service_requests SET status = 'pending_final_qc', work_completed_at = now() WHERE request_id = 'ZZ-S84-B';
  SELECT billing_status INTO st FROM public.billing_entries WHERE request_id = 'ZZ-S84-B';
  IF st IS DISTINCT FROM 'WAITING_FINAL_QC' THEN RAISE EXCEPTION 'SMOKE 84 FAILED: service mode did not record the service at completion (%)', st; END IF;
  INSERT INTO public.qc_events(request_id, qc_stage, result, performed_by, is_final_pass) VALUES ('ZZ-S84-B', 'final', 'pass', a, true);
  SELECT billing_status, final_qc_status INTO st, fs FROM public.billing_entries WHERE request_id = 'ZZ-S84-B';
  IF st <> 'READY' OR fs <> 'PASSED' THEN RAISE EXCEPTION 'SMOKE 84 FAILED: the pass did not make the line billable (% / %)', st, fs; END IF;
  SELECT count(*) INTO n FROM public.billing_entries WHERE request_id = 'ZZ-S84-B';
  IF n <> 1 THEN RAISE EXCEPTION 'SMOKE 84 FAILED: expected exactly one billing line, found %', n; END IF;
  UPDATE public.ledger_settings SET value = 'qc' WHERE key = 'billing_source';

  -- 3. the server-side gate
  UPDATE public.ledger_settings SET value = 'enforce' WHERE key = 'service_gate';
  INSERT INTO public.service_requests(request_id, swid, clinic_name, app_type, series, checked_in_by, status, work_done, app_sn)
    VALUES ('ZZ-S84-C', 910001, 'ZZ Smoke84 Clinic', 'Peizo', 'other', a, 'in_progress', 'REFURB', 'ZZ-SMOKE84-3');
  BEGIN
    UPDATE public.service_requests SET status = 'pending_final_qc' WHERE request_id = 'ZZ-S84-C';
    RAISE EXCEPTION 'SMOKE 84 FAILED: an incomplete REFURB was allowed through the gate';
  EXCEPTION WHEN SQLSTATE 'RP422' THEN GET STACKED DIAGNOSTICS msg = MESSAGE_TEXT;
  END;
  IF msg NOT LIKE '%still missing%' THEN RAISE EXCEPTION 'SMOKE 84 FAILED: unexpected gate message: %', msg; END IF;
  UPDATE public.ledger_settings SET value = 'off' WHERE key = 'service_gate';
  UPDATE public.service_requests SET status = 'pending_final_qc' WHERE request_id = 'ZZ-S84-C';

  -- 4. the electrical safety rule
  IF public._es_policy('ZZ-SMOKE84-4', 'NOT_REQUIRED') IS DISTINCT FROM (SELECT electrical_safety FROM public.qc_requirements WHERE model_prefix = '*') THEN
    RAISE EXCEPTION 'SMOKE 84 FAILED: the electrical safety policy did not decide';
  END IF;
  RAISE EXCEPTION 'SMOKE 84 PASSED - everything was rolled back';
END $$;
