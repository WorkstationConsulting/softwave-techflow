-- HAND-RUN, NOT A MIGRATION. Older TRT Stock records of units that were already used as replacements (found 2026-11-09, OP155004113 was one).
-- Step 1: look (changes nothing). On 2026-11-09 this returned 128 rows: 127 on jobs that shipped, 1 in progress.
SELECT s.stock_record_id, s.app_sn, s.condition, s.entered_at, r.request_id AS used_on, r.clinic_name, r.status
FROM stock_records s
JOIN service_requests r
  ON upper(btrim(r.replacement_sn)) = upper(btrim(s.app_sn))
 AND r.voided IS NOT TRUE
 AND r.work_done ILIKE '%REPLACEMENT%'
 AND coalesce(r.replacement_sn,'') <> coalesce(r.app_sn,'')
 AND r.checked_in_at > s.entered_at
WHERE s.exited_at IS NULL
ORDER BY s.entered_at DESC;

-- Step 2 (only after Isaac says yes; skip the one still in progress): close them. Each keeps its history, only exited_at is set.
-- UPDATE stock_records SET exited_at = now()
-- WHERE stock_record_id IN (
--   SELECT s.stock_record_id FROM stock_records s
--   JOIN service_requests r ON upper(btrim(r.replacement_sn)) = upper(btrim(s.app_sn))
--    AND r.voided IS NOT TRUE AND r.work_done ILIKE '%REPLACEMENT%' AND coalesce(r.replacement_sn,'') <> coalesce(r.app_sn,'')
--    AND r.checked_in_at > s.entered_at AND r.status = 'shipped'
--   WHERE s.exited_at IS NULL);
