-- Client-requested (2026-09-11, Isaac): "Let the intake counter be for
-- all Taylor checks in for the day." kpi_daily_calendar's "Intake" column
-- (the Live Production Calendar tile) currently counts every check-in
-- shop-wide, regardless of who did it -- a tech's Ad-Hoc check-in or an
-- admin backfilling a record counts the same as Taylor's real intake work.
-- Scoped to her specifically, same "look up by name" pattern already used
-- elsewhere in this app (Live Room's own "Received Today" tile was scoped
-- to Taylor the same way, 2026-08-24). Completed/QC Pass/QC Fail columns
-- are untouched -- only Intake, since only that column is meant to
-- represent Taylor's own work.
CREATE OR REPLACE FUNCTION public.kpi_daily_calendar(p_week_start date)
RETURNS TABLE(day_date date, intake bigint, completed bigint, qc_pass bigint, qc_fail bigint)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
  WITH days AS (
    SELECT generate_series(p_week_start, p_week_start + 4, '1 day')::DATE AS day_date
  ),
  taylor AS (
    SELECT user_id FROM users WHERE name = 'Taylor' LIMIT 1
  )
  SELECT d.day_date,
    (SELECT COUNT(*) FROM service_requests sr, taylor t
      WHERE sr.checked_in_by = t.user_id
        AND (sr.checked_in_at AT TIME ZONE 'America/New_York')::DATE = d.day_date),
    (SELECT COUNT(*) FROM service_requests sr WHERE (sr.work_completed_at AT TIME ZONE 'America/New_York')::DATE = d.day_date),
    (SELECT COUNT(*) FROM qc_events qe WHERE qe.qc_stage='final' AND qe.result='pass' AND (qe.performed_at AT TIME ZONE 'America/New_York')::DATE = d.day_date),
    (SELECT COUNT(*) FROM qc_events qe WHERE qe.qc_stage='final' AND qe.result='fail' AND (qe.performed_at AT TIME ZONE 'America/New_York')::DATE = d.day_date)
  FROM days d
  ORDER BY d.day_date;
$function$;
