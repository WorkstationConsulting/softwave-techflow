-- Client-reported (2026-09-11, Isaac/Taylor, with a screenshot of the Live
-- Production Calendar): "Monday Sept 7 (Labor Day, shop closed) shows real
-- Intake/Completed/QC Pass numbers." Confirmed a second, independent
-- instance of the same class of bug already fixed in the app's Billing
-- Diagnostics panel (nyDayRangeUTC) -- these 4 KPI RPCs bucket every date
-- with plain date_trunc(bucket, <timestamptz column>) / CURRENT_DATE,
-- which runs in the DATABASE'S session timezone (confirmed: UTC), not the
-- shop's real Eastern workday. The UTC day starts ~7-8pm the evening
-- before in Eastern time, so late-evening Eastern work gets counted on
-- the WRONG calendar day everywhere these feed the KPI Dashboard / Live
-- Production Calendar / KPI History.
--
-- Deliberately NOT changing the database's global default timezone --
-- that would silently change the meaning of every OTHER bare-date-string
-- query across the whole app (many of Techflow's own .gte()/.lt() calls
-- rely on the current UTC default), an unaudited blast radius nobody
-- asked for. Instead: each of these 4 functions explicitly converts to
-- 'America/New_York' before bucketing -- a real IANA zone name, so
-- EDT/EST (Daylight Saving) is resolved automatically by Postgres's own
-- tzdata, never a hardcoded offset. Same "dynamic, not hardcoded"
-- principle as the app-side nyDayRangeUTC helper.
--
-- CREATE OR REPLACE on all 4 -- same function names/signatures/return
-- shapes, nothing else changes. No new tables, no backfill (KPI figures
-- are computed live from service_requests/qc_events/billing_entries on
-- every read, not stored) -- the very next dashboard load already shows
-- corrected numbers, with one narrow exception: backlog_snapshots is a
-- real stored table (one row per day, written once by
-- kpi_capture_backlog_snapshot on whatever schedule calls it) --
-- yesterday's already-written snapshot_date values are untouched by this
-- migration; only snapshots captured from now on use the corrected
-- Eastern date.

CREATE OR REPLACE FUNCTION public.kpi_capture_backlog_snapshot()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
BEGIN
  INSERT INTO backlog_snapshots (snapshot_date, backlog_count, captured_at)
  SELECT (NOW() AT TIME ZONE 'America/New_York')::date, COUNT(*), NOW()
  FROM service_requests sr
  WHERE sr.status IN ('checked_in', 'stocked', 'needs_sorting', 'credit_hold')
  ON CONFLICT (snapshot_date) DO UPDATE SET backlog_count = EXCLUDED.backlog_count, captured_at = NOW();
END;
$function$;

CREATE OR REPLACE FUNCTION public.kpi_fpy(p_bucket text DEFAULT 'day'::text, p_periods integer DEFAULT 14)
RETURNS TABLE(period_start date, passed bigint, total bigint)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
  WITH first_final AS (
    SELECT request_id, result, performed_at,
           ROW_NUMBER() OVER (PARTITION BY request_id ORDER BY performed_at ASC) AS rn
    FROM qc_events
    WHERE qc_stage = 'final'
  )
  SELECT date_trunc(p_bucket, performed_at AT TIME ZONE 'America/New_York')::DATE AS period_start,
         COUNT(*) FILTER (WHERE result = 'pass') AS passed,
         COUNT(*) AS total
  FROM first_final
  WHERE rn = 1
    AND performed_at >= NOW() - (p_periods || ' ' || p_bucket || 's')::INTERVAL
  GROUP BY 1
  ORDER BY 1;
$function$;

CREATE OR REPLACE FUNCTION public.kpi_weekly_throughput(p_weeks integer DEFAULT 8)
RETURNS TABLE(week_start date, work_done text, unit_count bigint)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
  SELECT date_trunc('week', b.sent_out_at AT TIME ZONE 'America/New_York')::DATE AS week_start,
         COALESCE(sr.work_done, 'UNSPECIFIED') AS work_done,
         COUNT(*) AS unit_count
  FROM billing_entries b
  JOIN service_requests sr ON sr.request_id = b.request_id
  WHERE b.sent_out_at >= NOW() - (p_weeks || ' weeks')::INTERVAL
  GROUP BY 1, 2
  ORDER BY 1, 2;
$function$;

CREATE OR REPLACE FUNCTION public.kpi_period_summary(p_bucket text DEFAULT 'week'::text, p_periods integer DEFAULT 12)
RETURNS TABLE(period_start date, received bigint, completed bigint, avg_wait_days numeric, avg_repair_days numeric, fpy_pct numeric, avg_turnaround_days numeric, avg_backlog numeric)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  step_interval INTERVAL;
  lookback_interval INTERVAL;
  bucket TEXT := p_bucket;
BEGIN
  IF bucket = 'quarter' THEN
    step_interval := INTERVAL '3 months';
  ELSIF bucket = 'month' THEN
    step_interval := INTERVAL '1 month';
  ELSE
    bucket := 'week';
    step_interval := INTERVAL '1 week';
  END IF;
  lookback_interval := step_interval * GREATEST(p_periods, 1);

  RETURN QUERY
  WITH periods AS (
    SELECT DISTINCT date_trunc(bucket, d AT TIME ZONE 'America/New_York')::DATE AS period_start
    FROM generate_series(NOW() - lookback_interval, NOW(), step_interval) AS d
  ),
  received_per AS (
    SELECT date_trunc(bucket, checked_in_at AT TIME ZONE 'America/New_York')::DATE AS p, COUNT(*) AS received
    FROM service_requests
    WHERE checked_in_at >= NOW() - lookback_interval
    GROUP BY 1
  ),
  completed_rows AS (
    SELECT * FROM service_requests
    WHERE work_completed_at IS NOT NULL AND checked_in_at IS NOT NULL
      AND work_completed_at >= NOW() - lookback_interval
  ),
  completed_per AS (
    SELECT date_trunc(bucket, work_completed_at AT TIME ZONE 'America/New_York')::DATE AS p,
           COUNT(*) AS completed,
           AVG(EXTRACT(EPOCH FROM (work_completed_at - checked_in_at))/86400) AS avg_turnaround_days,
           AVG(EXTRACT(EPOCH FROM (grabbed_at - checked_in_at))/86400) FILTER (WHERE grabbed_at IS NOT NULL) AS avg_wait_days,
           AVG(EXTRACT(EPOCH FROM (work_completed_at - grabbed_at))/86400) FILTER (WHERE grabbed_at IS NOT NULL) AS avg_repair_days
    FROM completed_rows
    GROUP BY 1
  ),
  fpy_source AS (
    SELECT sr.request_id, sr.work_completed_at,
           (sr.status = 'shipped') AS is_shipped,
           EXISTS(SELECT 1 FROM qc_events qe WHERE qe.request_id = sr.request_id AND qe.qc_stage = 'final' AND qe.result = 'fail') AS ever_failed
    FROM service_requests sr
    WHERE sr.work_completed_at IS NOT NULL AND sr.work_completed_at >= NOW() - lookback_interval
  ),
  fpy_per AS (
    SELECT date_trunc(bucket, work_completed_at AT TIME ZONE 'America/New_York')::DATE AS p,
           COUNT(*) FILTER (WHERE is_shipped OR ever_failed) AS fpy_total,
           COUNT(*) FILTER (WHERE is_shipped AND NOT ever_failed) AS fpy_clean
    FROM fpy_source
    GROUP BY 1
  ),
  backlog_per AS (
    SELECT date_trunc(bucket, snapshot_date)::DATE AS p, AVG(backlog_count) AS avg_backlog
    FROM backlog_snapshots
    WHERE snapshot_date >= NOW() - lookback_interval
    GROUP BY 1
  )
  SELECT pr.period_start,
         COALESCE(r.received, 0),
         COALESCE(c.completed, 0),
         ROUND(c.avg_wait_days::NUMERIC, 1),
         ROUND(c.avg_repair_days::NUMERIC, 1),
         CASE WHEN f.fpy_total > 0 THEN ROUND((f.fpy_clean::NUMERIC / f.fpy_total) * 100, 0) ELSE NULL END,
         ROUND(c.avg_turnaround_days::NUMERIC, 1),
         ROUND(b.avg_backlog, 1)
  FROM periods pr
  LEFT JOIN received_per r ON r.p = pr.period_start
  LEFT JOIN completed_per c ON c.p = pr.period_start
  LEFT JOIN fpy_per f ON f.p = pr.period_start
  LEFT JOIN backlog_per b ON b.p = pr.period_start
  ORDER BY pr.period_start;
END;
$function$;
