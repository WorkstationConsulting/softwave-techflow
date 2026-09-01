-- Current Backlog KPI, redefined again (2026-09-01 call, per the
-- handbook's "waiting on a replacement" framing): Checked In + TRT Stock +
-- Credit Hold + Returned from MTS. Replaces the 2026-08-24 version
-- (Backlog/OOO/In Progress + Needs Sorting-by-Taylor) entirely -- kept in
-- sync with renderLiveRoom's currentBacklog and renderKpiDashboard's
-- kpiCurrentBacklog (same commit), same as every prior redefinition of
-- this KPI (migrations 47/48).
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
  WHERE sr.status IN ('checked_in', 'stocked', 'credit_hold', 'returned_from_mts')
  ON CONFLICT (snapshot_date) DO UPDATE SET backlog_count = EXCLUDED.backlog_count, captured_at = NOW();
END;
$function$;
