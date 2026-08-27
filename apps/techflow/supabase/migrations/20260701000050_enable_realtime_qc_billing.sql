-- Phase 2 of the realtime work (migration 49 did service_requests only).
-- Adds qc_events and billing_entries so QC results, tracking numbers, and
-- ship confirmations also push live instead of refreshing on the slower
-- 90s reconciliation cycle underneath. Same idempotent-guard pattern as 49.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'qc_events'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.qc_events;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'billing_entries'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.billing_entries;
  END IF;
END $$;
