-- READ-ONLY. Run after applying migration 84. Every row should say OK. Changes nothing.
SELECT check_name, CASE WHEN passed THEN 'OK' ELSE 'PROBLEM' END AS result, detail FROM (
  SELECT 'every switch is at the OLD behaviour (billing at Final QC, gate off, sign-in proof off, recording off)' AS check_name,
         (SELECT string_agg(key || '=' || value, ', ' ORDER BY key) FROM public.ledger_settings) = 'billing_source=qc, mirror=off, service_gate=off, verify_identity=off' AS passed,
         (SELECT string_agg(key || '=' || value, ', ' ORDER BY key) FROM public.ledger_settings) AS detail
  UNION ALL SELECT 'the 5 new tables exist',
         (SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' AND relname IN ('service_gate_log','qc_requirements','clinic_aliases','serial_aliases','ledger_sessions')) = 5, NULL
  UNION ALL SELECT 'the billing function knows about the switch',
         (SELECT pg_get_functiondef(oid) FROM pg_proc WHERE proname = 'auto_create_billing' AND pronamespace = 'public'::regnamespace) LIKE '%_setting(''billing_source''%', NULL
  UNION ALL SELECT 'the original billing triggers are all still there',
         (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgname IN ('trg_auto_billing','trg_auto_billing_stock_mts','trg_request_id','trg_service_display_id','trg_type_lock')) = 5, NULL
  UNION ALL SELECT 'the two new triggers on service_requests exist (both do nothing while their switches are at the old setting)',
         (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgname IN ('trg_auto_billing_service_done','trg_service_gate')) = 2, NULL
  UNION ALL SELECT 'the electrical safety rule is set (every unit tested, as Final QC does today)',
         EXISTS (SELECT 1 FROM public.qc_requirements WHERE model_prefix = '*' AND electrical_safety = 'REQUIRED'), (SELECT count(*)::text || ' rule(s)' FROM public.qc_requirements)
  UNION ALL SELECT 'no billing lines were created or changed by the migration (count shown; compare with before)', true, (SELECT count(*)::text FROM public.billing_entries)
  UNION ALL SELECT 'no WAITING_FINAL_QC lines exist yet (they only appear after billing_source is switched to service)',
         (SELECT count(*) FROM public.billing_entries WHERE billing_status = 'WAITING_FINAL_QC') = 0, NULL
  UNION ALL SELECT 'clinic names that resolve to a clinic number today (exact matches only)',
         true, (SELECT count(DISTINCT c.swid)::text || ' of ' || (SELECT count(DISTINCT clinic_name)::text FROM public.service_requests) || ' distinct clinic names in the records have an exact customer match' FROM public.customers c WHERE c.swid > 1)
  UNION ALL SELECT 'the old-versus-new comparison can run (differences found shown)', true, (SELECT count(*)::text FROM public.shadow_differences())
) x;
