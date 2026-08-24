-- Client-requested (2026-08-24): "add another tab with all stored weekly
-- history/KPI and let it be sortable my week and month and quarter of all
-- essential KPIs ... keep in mind scalability."
--
-- Real finding from investigation: most of these KPIs need no new
-- snapshot storage at all. Received, Completed, Avg Wait, Avg Repair
-- Time, First Pass Yield, and Avg Turnaround are all derived from
-- timestamp columns that never change once written (checked_in_at,
-- work_completed_at, grabbed_at, qc_events.performed_at) -- they
-- aggregate for ANY past period on demand, same date_trunc-bucketing
-- pattern already proven by kpi_fpy/kpi_weekly_throughput in migration
-- 12, just parameterized by bucket size (week/month/quarter) instead of
-- fixed. Only Current Backlog is a true point-in-time gauge that can't be
-- reconstructed after the fact from timestamps -- that's what
-- backlog_snapshots already exists for.
--
-- Separately: backlog_snapshots' own capture SQL (migration 12) used
-- `status NOT IN ('shipped','voided')` -- a much broader definition than
-- the live "Current Backlog" tile (checked_in/stocked/to_mts/credit_hold,
-- excluding SCRAP work_done). That mismatch meant today's one piece of
-- KPI history never actually matched what's shown live. Fixed below so
-- both agree, going forward.

CREATE OR REPLACE FUNCTION kpi_capture_backlog_snapshot()
RETURNS VOID AS $$
BEGIN
  INSERT INTO backlog_snapshots (snapshot_date, backlog_count, captured_at)
  SELECT CURRENT_DATE, COUNT(*), NOW()
  FROM service_requests
  WHERE status IN ('checked_in','stocked','to_mts','credit_hold')
    AND UPPER(COALESCE(work_done,'')) <> 'SCRAP'
  ON CONFLICT (snapshot_date) DO UPDATE SET backlog_count = EXCLUDED.backlog_count, captured_at = NOW();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

-- ── Period KPI history: week/month/quarter, "cascadable" (the client's
-- word) read as drill-down -- the frontend calls this once per bucket
-- size to let a Quarter row expand into its Months, a Month row expand
-- into its Weeks, same RPC each time, just a different p_bucket. plpgsql
-- (not plain SQL like kpi_fpy) specifically to resolve 'quarter' to a
-- real INTERVAL safely -- Postgres has no native "1 quarter" interval
-- literal, so it's computed as 3 months instead, while date_trunc itself
-- (which DOES support 'quarter' as a real field) is used unchanged. ──
CREATE OR REPLACE FUNCTION kpi_period_summary(p_bucket TEXT DEFAULT 'week', p_periods INT DEFAULT 12)
RETURNS TABLE(
  period_start DATE, received BIGINT, completed BIGINT,
  avg_wait_days NUMERIC, avg_repair_days NUMERIC,
  fpy_pct NUMERIC, avg_turnaround_days NUMERIC, avg_backlog NUMERIC
) AS $$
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
    SELECT DISTINCT date_trunc(bucket, d)::DATE AS period_start
    FROM generate_series(NOW() - lookback_interval, NOW(), step_interval) AS d
  ),
  received_per AS (
    SELECT date_trunc(bucket, checked_in_at)::DATE AS p, COUNT(*) AS received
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
    SELECT date_trunc(bucket, work_completed_at)::DATE AS p,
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
    SELECT date_trunc(bucket, work_completed_at)::DATE AS p,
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
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions STABLE;

REVOKE EXECUTE ON FUNCTION kpi_period_summary(TEXT, INT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION kpi_period_summary(TEXT, INT) TO authenticated;
