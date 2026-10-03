-- Rolls back 20260701000083. Drops ONLY the objects that migration created.
-- Nothing that existed before it is touched (no existing table, view, function or trigger is named here),
-- so it is safe to run at any time, including after a partial or failed apply.
-- NOTE: it deletes whatever has been recorded in the new tables since. If the ledger has been used for
-- real, export it first (COPY ... TO) because it cannot be rebuilt from the old tables.

-- 1. Views first (they read the tables).
DROP VIEW IF EXISTS public.replacements_workspace;
DROP VIEW IF EXISTS public.stock_read_model;
DROP VIEW IF EXISTS public.service_records_v;
DROP VIEW IF EXISTS public.serial_current_state;

-- 2. Every function this migration created, by name (all overloads of these names).
DO $$
DECLARE f record;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure AS sig
      FROM pg_proc p
     WHERE p.pronamespace = 'public'::regnamespace
       AND p.proname IN (
         'serial_move','serial_observe','rep_observe_assignment','ship_observe_out','serial_correct','serial_timeline','client_ledger','client_summary',
         'rep_create_obligation','rep_receive_original','rep_return_original_to_stock','rep_assign','rep_release',
         'rep_cancel','rep_dispatch','rep_backfill_report','rep_backfill_obligations',
         'qc_request_cycle','qc_record_result','qc_service_changed',
         'ship_create','ship_dispatch','ship_confirm_delivery','_dispatch_item',
         'acct_record_service','acct_decide',
         'legacy_scan','legacy_map_build','serial_backfill_from_stock',
         '_append_event','_stock_open','_stock_close','_service_version','_serial_lock','_outbox',
         '_receipt_save','_receipt_replay','_rp_fail','_sn','_require','serial_events_immutable')
  LOOP
    EXECUTE 'DROP FUNCTION IF EXISTS ' || f.sig || ' CASCADE';
  END LOOP;
END $$;

-- 3. Tables, children before parents.
DROP TABLE IF EXISTS public.accounting_activity;
DROP TABLE IF EXISTS public.shipment_items;
DROP TABLE IF EXISTS public.shipments;
DROP TABLE IF EXISTS public.qc_attempts;
DROP TABLE IF EXISTS public.qc_cycles;
DROP TABLE IF EXISTS public.replacement_assignments;
DROP TABLE IF EXISTS public.stock_episodes;
DROP TABLE IF EXISTS public.replacement_obligations;
DROP TABLE IF EXISTS public.migration_quarantine;
DROP TABLE IF EXISTS public.legacy_map;
DROP TABLE IF EXISTS public.outbox;
DROP TABLE IF EXISTS public.command_receipts;
DROP TABLE IF EXISTS public.serial_service_versions;
DROP TRIGGER IF EXISTS trg_serial_events_immutable ON public.serial_events;
DROP TABLE IF EXISTS public.serial_events;
DROP TABLE IF EXISTS public.ledger_settings;
DROP TABLE IF EXISTS public.location_kinds;
