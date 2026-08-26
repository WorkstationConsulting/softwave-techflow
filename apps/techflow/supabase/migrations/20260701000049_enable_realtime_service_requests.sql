-- Enables Supabase Realtime (Postgres logical-replication push) for
-- service_requests -- the table Live Room's 8-second polling loop was
-- re-fetching in full every cycle. Only service_requests is added in this
-- first phase (not qc_events/billing_entries too) to keep the change
-- narrowly scoped and verifiable; those stay on the existing periodic
-- refresh for now, reconciled client-side on the same cadence as before.
--
-- Idempotent: ADD TABLE fails loudly (not silently) if the table is
-- already in the publication, so guard with a existence check the same way
-- the other tables already in supabase_realtime would have been added.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'service_requests'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.service_requests;
  END IF;
END $$;
