-- READ-ONLY. Run after applying migration 83. Every row should say OK. Changes nothing.
SELECT check_name, CASE WHEN passed THEN 'OK' ELSE 'PROBLEM' END AS result, detail FROM (
  SELECT 'all 16 new tables exist' AS check_name,
         (SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' AND relname IN
           ('location_kinds','serial_events','serial_service_versions','stock_episodes','replacement_obligations','replacement_assignments',
            'qc_cycles','qc_attempts','shipments','shipment_items','accounting_activity','command_receipts','outbox','legacy_map','migration_quarantine','ledger_settings')) = 16 AS passed,
         NULL::text AS detail
  UNION ALL SELECT 'all 4 new views exist',
         (SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='v' AND relname IN
           ('serial_current_state','stock_read_model','replacements_workspace','service_records_v')) = 4, NULL
  UNION ALL SELECT 'row-level security is on for every new table',
         (SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' AND NOT relrowsecurity AND relname IN
           ('location_kinds','serial_events','serial_service_versions','stock_episodes','replacement_obligations','replacement_assignments',
            'qc_cycles','qc_attempts','shipments','shipment_items','accounting_activity','command_receipts','outbox','legacy_map','migration_quarantine','ledger_settings')) = 0, NULL
  UNION ALL SELECT 'the ledger refuses edits (append-only trigger present)',
         EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='trg_serial_events_immutable' AND NOT tgisinternal), NULL
  UNION ALL SELECT 'no trigger was added to any EXISTING table by this change',
         (SELECT count(*) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid
           WHERE NOT t.tgisinternal AND c.relnamespace='public'::regnamespace
             AND c.relname IN ('service_requests','applicators','billing_entries','qc_events')
             AND t.tgname LIKE '%serial_events%') = 0, NULL
  UNION ALL SELECT 'existing service records untouched (count shown)', true, (SELECT count(*)::text FROM service_requests)
  UNION ALL SELECT 'new tables hold (events / obligations / shipments / accounting rows)', true,
         (SELECT (SELECT count(*) FROM serial_events) || ' / ' || (SELECT count(*) FROM replacement_obligations) || ' / ' ||
                 (SELECT count(*) FROM shipments) || ' / ' || (SELECT count(*) FROM accounting_activity))
  UNION ALL SELECT 'no charge was invented (accounting rows carrying an amount)', (SELECT count(*) FROM accounting_activity WHERE amount IS NOT NULL) = 0, NULL
  UNION ALL SELECT 'at most one open stock stay per serial',
         NOT EXISTS (SELECT 1 FROM stock_episodes WHERE exited_at IS NULL GROUP BY app_sn HAVING count(*) > 1), NULL
  UNION ALL SELECT 'at most one active reservation per serial',
         NOT EXISTS (SELECT 1 FROM replacement_assignments WHERE released_at IS NULL AND completed_at IS NULL GROUP BY outgoing_sn HAVING count(*) > 1), NULL
  UNION ALL SELECT 'the permission check can find people allowed to act (active admins, not view-only)',
         (SELECT count(*) FROM users WHERE role = 'admin' AND active AND NOT COALESCE(view_only, false)) > 0,
         (SELECT count(*)::text FROM users WHERE role = 'admin' AND active AND NOT COALESCE(view_only, false))
  UNION ALL SELECT 'all 26 commands and read functions exist',
         (SELECT count(DISTINCT proname) FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN
           ('serial_move','serial_observe','serial_correct','serial_timeline','client_ledger','client_summary','rep_create_obligation','rep_receive_original',
            'rep_return_original_to_stock','rep_assign','rep_release','rep_cancel','rep_dispatch','rep_observe_assignment','rep_backfill_report',
            'rep_backfill_obligations','qc_request_cycle','qc_record_result','qc_service_changed','ship_create','ship_dispatch','ship_confirm_delivery',
            'ship_observe_out','acct_record_service','acct_decide','serial_backfill_from_stock')) = 26, NULL
) x;
