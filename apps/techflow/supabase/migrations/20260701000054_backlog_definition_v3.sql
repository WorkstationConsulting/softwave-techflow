-- Client-requested (2026-09-02 call): Current Backlog redefined again --
-- "TRT stock, checked in, needs sorting, credit hold and ready queue
-- total." Ready Queue is status 'checked_in' itself (confirmed via the
-- app's own list_ready_queue query), not a separate addition -- so this
-- is Checked In + TRT Stock (stocked) + Needs Sorting + Credit Hold.
-- Replaces the 2026-09-01 version (Checked In + TRT Stock + Credit Hold +
-- Returned from MTS) entirely. Verified against live data before
-- shipping: old = 5, new = 30 (mostly needs_sorting, 25 of those).
-- Only the status list changes -- everything else (search_path,
-- captured_at, ON CONFLICT clause) copied verbatim from the real current
-- function definition, checked live before writing this, not assumed.
CREATE OR REPLACE FUNCTION public.kpi_capture_backlog_snapshot()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
BEGIN
  INSERT INTO backlog_snapshots (snapshot_date, backlog_count, captured_at)
  SELECT CURRENT_DATE, COUNT(*), NOW()
  FROM service_requests sr
  WHERE sr.status IN ('checked_in', 'stocked', 'needs_sorting', 'credit_hold')
  ON CONFLICT (snapshot_date) DO UPDATE SET backlog_count = EXCLUDED.backlog_count, captured_at = NOW();
END;
$function$;
