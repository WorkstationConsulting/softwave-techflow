-- Isaac 2026-11-20 (call with Amanda): "backfill it since we have the data". Records, per applicator serial, the FIRST service where the
-- "pressure sensor w/ oil" part was chosen, so every export of that serial says TRUE with that install date until it is changed again.
-- It follows the serial, not the ticket (applicators.design_updates, migration 80).
--
-- RUN ORDER:  1) migration 80 (applicator_design_updates) must already be run.  2) run the SELECT below and read it.  3) run the UPDATE.
-- It only ADDS the key "pressure_sensor_oil" to a serial that does not have it yet. It never overwrites an install someone already ticked, and it changes nothing else.
-- The date is the Eastern date the unit passed Final QC on that service (falling back to the day the work was completed, then the check-in day), because "built and passed final QC" is the install date Isaac described.
-- Rollback: UPDATE applicators SET design_updates = design_updates - 'pressure_sensor_oil' WHERE design_updates->'pressure_sensor_oil'->>'by' = 'backfill 2026-11-20';

-- 1. DRY RUN: what would be written (one row per serial)
WITH first_install AS (
  SELECT DISTINCT ON (upper(trim(s.app_sn)))
         upper(trim(s.app_sn)) AS sn, s.request_id, s.service_display_id AS sid, s.technician,
         COALESCE((SELECT min(q.performed_at) FROM qc_events q WHERE q.request_id = s.request_id AND q.is_final_pass), s.work_completed_at, s.checked_in_at) AS at
  FROM service_requests s
  WHERE NOT COALESCE(s.voided, false) AND s.app_sn IS NOT NULL AND trim(s.app_sn) <> ''
    AND s.parts_replaced ~* 'pressure[ _-]*sensor[^,]*oil|oil[^,]*pressure[ _-]*sensor'
  ORDER BY upper(trim(s.app_sn)), COALESCE((SELECT min(q.performed_at) FROM qc_events q WHERE q.request_id = s.request_id AND q.is_final_pass), s.work_completed_at, s.checked_in_at)
)
SELECT f.sn, to_char(f.at AT TIME ZONE 'America/New_York', 'YYYY-MM-DD') AS install_date, f.sid, f.request_id,
       (a.app_sn IS NULL) AS serial_missing_from_applicators, (a.design_updates ? 'pressure_sensor_oil') AS already_has_it
FROM first_install f LEFT JOIN applicators a ON upper(trim(a.app_sn)) = f.sn
ORDER BY f.at;

-- 2. THE BACKFILL (run after reading the dry run)
-- WITH first_install AS ( ...same as above... )
-- UPDATE applicators a
--    SET design_updates = a.design_updates || jsonb_build_object('pressure_sensor_oil', jsonb_build_object(
--          'on', to_char(f.at AT TIME ZONE 'America/New_York', 'YYYY-MM-DD'), 'ticket', f.request_id, 'sid', f.sid, 'by', 'backfill 2026-11-20', 'at', f.at))
--   FROM first_install f
--  WHERE upper(trim(a.app_sn)) = f.sn AND NOT (a.design_updates ? 'pressure_sensor_oil');
