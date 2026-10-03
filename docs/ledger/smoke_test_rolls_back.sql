-- SAFE SMOKE TEST. Walks one full replacement through the new commands using made-up serials, checks every
-- step, and then ALWAYS cancels itself, so nothing it did is kept.
-- You will see an error box at the end saying:
--     SMOKE TEST PASSED - everything was rolled back          <- that is the GOOD result.
-- Any other message means a step failed and says which one. Nothing is saved either way.
-- (It acts as the first active admin it finds, because every command must name who is doing it.)
DO $$
DECLARE a uuid; o jsonb; r jsonb; st text; k text := 'smoke-' || gen_random_uuid();
BEGIN
  SELECT user_id INTO a FROM public.users WHERE role = 'admin' AND active AND NOT COALESCE(view_only, false) ORDER BY name LIMIT 1;
  IF a IS NULL THEN RAISE EXCEPTION 'SMOKE FAILED: no active admin found to act as'; END IF;
  o := public.rep_create_obligation(k||'1', 'ZZ Smoke Clinic', 'ZZ-SMOKE-CASE', 'ZZ-SMOKE-ORIG', 'RECEIVED', NULL, NULL, NULL, 'UNKNOWN', a);
  IF o->>'status' <> 'AWAITING_REPLACEMENT' THEN RAISE EXCEPTION 'SMOKE FAILED at create: %', o; END IF;
  r := public.rep_return_original_to_stock(k||'2', (o->>'obligation_id')::uuid, NULL, true, 'NEEDS_WORK', NULL, a);
  IF r->>'ok' <> 'true' THEN RAISE EXCEPTION 'SMOKE FAILED at return to stock: %', r; END IF;
  PERFORM public.serial_move(k||'3', 'ZZ-SMOKE-OUT', 'TRT_STOCK', 'smoke', NULL, a, NULL, NULL, 'ZZ Other Clinic');
  r := public.rep_assign(k||'4', (o->>'obligation_id')::uuid, 'ZZ-SMOKE-OUT', NULL, false, NULL, a, 'NOT_REQUIRED');
  IF r->>'status' <> 'QC_PENDING' THEN RAISE EXCEPTION 'SMOKE FAILED at assign (expected QC_PENDING): %', r; END IF;
  BEGIN
    PERFORM public.rep_dispatch(k||'5', (o->>'obligation_id')::uuid, 'ZZ-SMOKE-OUT', NULL, 'TRK', a, 'CARRIER', 'UPS');
    RAISE EXCEPTION 'SMOKE FAILED: dispatch was allowed before any test';
  EXCEPTION WHEN SQLSTATE 'RP422' THEN NULL; END;
  BEGIN
    PERFORM public.rep_dispatch(k||'5b', (o->>'obligation_id')::uuid, 'ZZ-SMOKE-OUT', NULL, 'TRK', NULL, 'CARRIER', 'UPS');
    RAISE EXCEPTION 'SMOKE FAILED: a command with no named person was allowed';
  EXCEPTION WHEN SQLSTATE 'RP403' THEN NULL; END;
  PERFORM public.qc_record_result(k||'6', (SELECT id FROM public.qc_cycles WHERE app_sn='ZZ-SMOKE-OUT'), 'ZZ-SMOKE-OUT', 'PASS', 1, NULL, 'smoke test exemption', NULL, a);
  r := public.rep_dispatch(k||'7', (o->>'obligation_id')::uuid, 'ZZ-SMOKE-OUT', NULL, 'TRK', a, 'CARRIER', 'UPS');
  IF r->>'status' <> 'FULFILLED' THEN RAISE EXCEPTION 'SMOKE FAILED at dispatch: %', r; END IF;
  SELECT location INTO st FROM public.serial_current_state WHERE app_sn='ZZ-SMOKE-OUT';
  IF st <> 'IN_TRANSIT' THEN RAISE EXCEPTION 'SMOKE FAILED: expected IN_TRANSIT, got %', st; END IF;
  IF (SELECT count(*) FROM public.service_requests WHERE clinic_name='ZZ Smoke Clinic' OR app_sn LIKE 'ZZ-SMOKE%') <> 0 THEN
    RAISE EXCEPTION 'SMOKE FAILED: the old tables were touched'; END IF;
  RAISE EXCEPTION 'SMOKE TEST PASSED - everything was rolled back';
END $$;
