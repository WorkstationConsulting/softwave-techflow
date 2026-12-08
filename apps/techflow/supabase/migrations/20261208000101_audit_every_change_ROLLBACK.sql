-- Rolls back migration 101. Audit rows already written stay (the log is append-only); only the triggers and functions go.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['service_requests','billing_entries','stock_records','priority_alerts','applicators','qc_events','void_records','correction_records','mts_events','recharge_generations','cartridge_shipments'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_record ON public.%I', t); END IF;
  END LOOP;
END $$;
DROP TRIGGER IF EXISTS trg_audit_fill_context ON audit_log;
DROP FUNCTION IF EXISTS audit_fill_context();
DROP FUNCTION IF EXISTS audit_record_change();
DROP FUNCTION IF EXISTS audit_person();
-- The category list keeps 'record' (rows that use it must stay valid); nothing else was changed.
