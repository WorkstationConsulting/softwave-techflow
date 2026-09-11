-- Second pass of the same fix as migration 71 -- kpi_daily_calendar is the
-- REAL source of the "Live Production Calendar" tile Isaac's screenshot
-- showed (Intake/Completed/QC Pass/QC Fail per day), not the 4 functions
-- migration 71 already patched. Its bug is even more direct: `sr.
-- checked_in_at::DATE` is a plain cast on a timestamptz, which resolves in
-- the database's session timezone (confirmed UTC) -- the exact class of
-- bug already explained in migration 71's header. Same fix: explicit
-- `AT TIME ZONE 'America/New_York'` before the date cast, a real IANA zone
-- name so EDT/EST is resolved automatically, not a hardcoded offset.
CREATE OR REPLACE FUNCTION public.kpi_daily_calendar(p_week_start date)
RETURNS TABLE(day_date date, intake bigint, completed bigint, qc_pass bigint, qc_fail bigint)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
  WITH days AS (
    SELECT generate_series(p_week_start, p_week_start + 4, '1 day')::DATE AS day_date
  )
  SELECT d.day_date,
    (SELECT COUNT(*) FROM service_requests sr WHERE (sr.checked_in_at AT TIME ZONE 'America/New_York')::DATE = d.day_date),
    (SELECT COUNT(*) FROM service_requests sr WHERE (sr.work_completed_at AT TIME ZONE 'America/New_York')::DATE = d.day_date),
    (SELECT COUNT(*) FROM qc_events qe WHERE qe.qc_stage='final' AND qe.result='pass' AND (qe.performed_at AT TIME ZONE 'America/New_York')::DATE = d.day_date),
    (SELECT COUNT(*) FROM qc_events qe WHERE qe.qc_stage='final' AND qe.result='fail' AND (qe.performed_at AT TIME ZONE 'America/New_York')::DATE = d.day_date)
  FROM days d
  ORDER BY d.day_date;
$function$;
