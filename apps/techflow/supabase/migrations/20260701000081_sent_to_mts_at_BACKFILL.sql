-- Backfill for 20260701000081_sent_to_mts_at.sql
--
-- Recovers the historical "sent to MTS" date from audit_log, which has been
-- recording it as a side effect all along: category 'mts', action
-- 'Sent to MTS Germany', written at the moment the job was saved.
--
-- Coverage, measured on live data 2026-09-29: 95 such audit entries exist and
-- they cover 41 of the 52 units currently at MTS. The other 11 predate the
-- audit entry or were imported, and are deliberately left NULL rather than
-- guessed at -- a wrong date here would sort a unit to the wrong place and
-- quietly mislead a tech looking for what they just sent.
--
-- Uses the EARLIEST matching entry per request: a unit can be sent to MTS,
-- come back and go again, and the first send is what "when did this go to MTS"
-- means for the row as it stands.
--
-- Idempotent: only fills rows where the column is still NULL, so re-running it
-- changes nothing and it can never overwrite a real value the app has since
-- written. Touches no other column.
--
-- Run AFTER 20260701000081_sent_to_mts_at.sql.
UPDATE public.service_requests s
SET sent_to_mts_at = a.first_sent
FROM (
  SELECT request_id, min(created_at) AS first_sent
  FROM public.audit_log
  WHERE action = 'Sent to MTS Germany'
    AND request_id IS NOT NULL
    AND request_id <> ''
  GROUP BY request_id
) a
WHERE s.request_id = a.request_id
  AND s.sent_to_mts_at IS NULL;

-- What it did, and what is left unfilled:
SELECT
  count(*) FILTER (WHERE sent_to_mts_at IS NOT NULL)                       AS now_dated,
  count(*) FILTER (WHERE sent_to_mts_at IS NULL)                           AS still_blank,
  count(*)                                                                  AS units_at_mts
FROM public.service_requests
WHERE NOT voided
  AND (status = 'to_mts' OR upper(coalesce(work_done,'')) = 'REPAIR-SENT TO MTS');
