-- KPI Dashboard: real aggregation, no fabricated data.
--
-- Three genuine schema gaps found before building this (see migrations
-- README for full reasoning): no timestamp for "tech finished the repair"
-- distinct from Final QC pass, no structured Functional/Cosmetic fail
-- categorization, and no historical backlog snapshot mechanism (backlog is
-- a point-in-time count, unlike throughput it can't be reconstructed after
-- the fact from timestamps that don't exist).

ALTER TABLE service_requests ADD COLUMN work_completed_at TIMESTAMPTZ;
ALTER TABLE qc_events ADD COLUMN fail_category TEXT CHECK (fail_category IN ('functional','cosmetic'));

CREATE TABLE backlog_snapshots (
  snapshot_date  DATE PRIMARY KEY,
  backlog_count  INTEGER NOT NULL,
  captured_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE backlog_snapshots ENABLE ROW LEVEL SECURITY;
CREATE POLICY "authenticated_softwavetrt" ON backlog_snapshots FOR ALL USING (is_softwavetrt_user());

-- ── Backlog snapshot capture — called once per app load (init()), idempotent ──
CREATE OR REPLACE FUNCTION kpi_capture_backlog_snapshot()
RETURNS VOID AS $$
BEGIN
  INSERT INTO backlog_snapshots (snapshot_date, backlog_count, captured_at)
  SELECT CURRENT_DATE, COUNT(*), NOW()
  FROM service_requests
  WHERE status NOT IN ('shipped','voided')
  ON CONFLICT (snapshot_date) DO UPDATE SET backlog_count = EXCLUDED.backlog_count, captured_at = NOW();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

-- ── Weekly throughput: ship-date-based (consistent with the existing
-- "Units Shipped" chart semantics), stacked by work type ──
CREATE OR REPLACE FUNCTION kpi_weekly_throughput(p_weeks INT DEFAULT 8)
RETURNS TABLE(week_start DATE, work_done TEXT, unit_count BIGINT) AS $$
  SELECT date_trunc('week', b.sent_out_at)::DATE AS week_start,
         COALESCE(sr.work_done, 'UNSPECIFIED') AS work_done,
         COUNT(*) AS unit_count
  FROM billing_entries b
  JOIN service_requests sr ON sr.request_id = b.request_id
  WHERE b.sent_out_at >= NOW() - (p_weeks || ' weeks')::INTERVAL
  GROUP BY 1, 2
  ORDER BY 1, 2;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public, extensions STABLE;

-- ── Top repair/part drivers: unnest the comma-joined REPAIR_TAGS values ──
CREATE OR REPLACE FUNCTION kpi_top_repair_drivers(p_weeks INT DEFAULT 12, p_limit INT DEFAULT 10)
RETURNS TABLE(tag TEXT, occurrences BIGINT) AS $$
  SELECT trim(t) AS tag, COUNT(*) AS occurrences
  FROM service_requests sr,
       unnest(string_to_array(sr.parts_replaced, ',')) AS t
  WHERE sr.checked_in_at >= NOW() - (p_weeks || ' weeks')::INTERVAL
    AND sr.parts_replaced IS NOT NULL AND trim(t) <> ''
  GROUP BY 1
  ORDER BY 2 DESC
  LIMIT p_limit;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public, extensions STABLE;

-- ── Weekly trend for a specific set of driver tags (frontend passes the
-- top-3 tag names learned from kpi_top_repair_drivers) ──
CREATE OR REPLACE FUNCTION kpi_driver_weekly_trend(p_tags TEXT[], p_weeks INT DEFAULT 12)
RETURNS TABLE(week_start DATE, tag TEXT, occurrences BIGINT) AS $$
  SELECT date_trunc('week', sr.checked_in_at)::DATE AS week_start,
         trim(t) AS tag, COUNT(*) AS occurrences
  FROM service_requests sr,
       unnest(string_to_array(sr.parts_replaced, ',')) AS t
  WHERE sr.checked_in_at >= NOW() - (p_weeks || ' weeks')::INTERVAL
    AND trim(t) = ANY(p_tags)
  GROUP BY 1, 2
  ORDER BY 1, 2;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public, extensions STABLE;

-- ── First Pass Yield: only each job's FIRST final QC event counts. A job
-- can legitimately have multiple final QC events now (fail, then a later
-- pass) since the Final QC Fail redesign -- counting every event would
-- understate FPY by double-counting retries as extra failures. ──
CREATE OR REPLACE FUNCTION kpi_fpy(p_bucket TEXT DEFAULT 'day', p_periods INT DEFAULT 14)
RETURNS TABLE(period_start DATE, passed BIGINT, total BIGINT) AS $$
  WITH first_final AS (
    SELECT request_id, result, performed_at,
           ROW_NUMBER() OVER (PARTITION BY request_id ORDER BY performed_at ASC) AS rn
    FROM qc_events
    WHERE qc_stage = 'final'
  )
  SELECT date_trunc(p_bucket, performed_at)::DATE AS period_start,
         COUNT(*) FILTER (WHERE result = 'pass') AS passed,
         COUNT(*) AS total
  FROM first_final
  WHERE rn = 1
    AND performed_at >= NOW() - (p_periods || ' ' || p_bucket || 's')::INTERVAL
  GROUP BY 1
  ORDER BY 1;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public, extensions STABLE;

-- ── Functional vs Cosmetic fail counts ──
CREATE OR REPLACE FUNCTION kpi_fail_categories(p_days INT DEFAULT 30)
RETURNS TABLE(functional BIGINT, cosmetic BIGINT, uncategorized BIGINT) AS $$
  SELECT COUNT(*) FILTER (WHERE fail_category = 'functional'),
         COUNT(*) FILTER (WHERE fail_category = 'cosmetic'),
         COUNT(*) FILTER (WHERE fail_category IS NULL)
  FROM qc_events
  WHERE result = 'fail' AND qc_stage = 'final'
    AND performed_at >= NOW() - (p_days || ' days')::INTERVAL;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public, extensions STABLE;

-- ── Daily units tested (Final QC submissions per day) ──
CREATE OR REPLACE FUNCTION kpi_daily_units_tested(p_days INT DEFAULT 14)
RETURNS TABLE(test_date DATE, unit_count BIGINT) AS $$
  SELECT performed_at::DATE AS test_date, COUNT(*) AS unit_count
  FROM qc_events
  WHERE qc_stage = 'final' AND performed_at >= NOW() - (p_days || ' days')::INTERVAL
  GROUP BY 1
  ORDER BY 1;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public, extensions STABLE;

-- ── Backlog vs throughput per week: backlog = last real snapshot of that
-- week (null until snapshots accumulate -- never backfilled/fake), shipped
-- = real ship-date count ──
CREATE OR REPLACE FUNCTION kpi_backlog_vs_throughput(p_weeks INT DEFAULT 8)
RETURNS TABLE(week_start DATE, backlog INTEGER, shipped BIGINT) AS $$
  WITH weeks AS (
    SELECT date_trunc('week', d)::DATE AS week_start
    FROM generate_series(NOW() - (p_weeks || ' weeks')::INTERVAL, NOW(), '1 week') AS d
  ),
  last_snapshot_per_week AS (
    SELECT DISTINCT ON (date_trunc('week', snapshot_date))
           date_trunc('week', snapshot_date)::DATE AS week_start, backlog_count
    FROM backlog_snapshots
    ORDER BY date_trunc('week', snapshot_date), snapshot_date DESC
  ),
  shipped_per_week AS (
    SELECT date_trunc('week', sent_out_at)::DATE AS week_start, COUNT(*) AS shipped
    FROM billing_entries
    WHERE sent_out_at IS NOT NULL
    GROUP BY 1
  )
  SELECT w.week_start, s.backlog_count, COALESCE(sh.shipped, 0)
  FROM weeks w
  LEFT JOIN last_snapshot_per_week s ON s.week_start = w.week_start
  LEFT JOIN shipped_per_week sh ON sh.week_start = w.week_start
  ORDER BY w.week_start;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public, extensions STABLE;

-- ── Daily production calendar for a given Mon-Fri week ──
CREATE OR REPLACE FUNCTION kpi_daily_calendar(p_week_start DATE)
RETURNS TABLE(day_date DATE, intake BIGINT, completed BIGINT, qc_pass BIGINT, qc_fail BIGINT) AS $$
  WITH days AS (
    SELECT generate_series(p_week_start, p_week_start + 4, '1 day')::DATE AS day_date
  )
  SELECT d.day_date,
    (SELECT COUNT(*) FROM service_requests sr WHERE sr.checked_in_at::DATE = d.day_date),
    (SELECT COUNT(*) FROM service_requests sr WHERE sr.work_completed_at::DATE = d.day_date),
    (SELECT COUNT(*) FROM qc_events qe WHERE qe.qc_stage='final' AND qe.result='pass' AND qe.performed_at::DATE = d.day_date),
    (SELECT COUNT(*) FROM qc_events qe WHERE qe.qc_stage='final' AND qe.result='fail' AND qe.performed_at::DATE = d.day_date)
  FROM days d
  ORDER BY d.day_date;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public, extensions STABLE;

-- Lock all of these down the same way as increment_refurb_count: no public/
-- anon access, only real signed-in staff.
REVOKE EXECUTE ON FUNCTION kpi_capture_backlog_snapshot() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION kpi_weekly_throughput(INT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION kpi_top_repair_drivers(INT, INT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION kpi_driver_weekly_trend(TEXT[], INT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION kpi_fpy(TEXT, INT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION kpi_fail_categories(INT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION kpi_daily_units_tested(INT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION kpi_backlog_vs_throughput(INT) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION kpi_daily_calendar(DATE) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION kpi_capture_backlog_snapshot() TO authenticated;
GRANT EXECUTE ON FUNCTION kpi_weekly_throughput(INT) TO authenticated;
GRANT EXECUTE ON FUNCTION kpi_top_repair_drivers(INT, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION kpi_driver_weekly_trend(TEXT[], INT) TO authenticated;
GRANT EXECUTE ON FUNCTION kpi_fpy(TEXT, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION kpi_fail_categories(INT) TO authenticated;
GRANT EXECUTE ON FUNCTION kpi_daily_units_tested(INT) TO authenticated;
GRANT EXECUTE ON FUNCTION kpi_backlog_vs_throughput(INT) TO authenticated;
GRANT EXECUTE ON FUNCTION kpi_daily_calendar(DATE) TO authenticated;
