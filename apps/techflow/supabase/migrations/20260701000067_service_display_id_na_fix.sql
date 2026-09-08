-- Fix caught in review right after migration 66 applied: "unknown SN"
-- check-ins store the literal string 'N/A' in app_sn (not NULL), which
-- generate_service_display_id() didn't account for -- every unknown-SN
-- job was being counted as "the same physical unit" as every other
-- unknown-SN job, incrementing R## across genuinely unrelated units.
-- Confirmed against real data: SW-1832 (R01) and SW-1864 (R02) were
-- both 'N/A' app_sn, unrelated jobs, wrongly showing as the same
-- unit's 1st and 2nd service.
CREATE OR REPLACE FUNCTION generate_service_display_id()
RETURNS TRIGGER AS $$
DECLARE
  rev_count INTEGER;
BEGIN
  IF NEW.service_display_id IS NULL OR NEW.service_display_id = '' THEN
    IF NEW.app_sn IS NOT NULL AND NEW.app_sn <> 'N/A' THEN
      SELECT count(*) + 1 INTO rev_count FROM service_requests WHERE app_sn = NEW.app_sn;
    ELSE
      rev_count := 1;
    END IF;
    NEW.service_display_id := 'SRV-' || to_char(now(), 'YYMMDD') || '-'
      || LPAD(nextval('srv_display_seq')::TEXT, 4, '0') || '-R' || LPAD(rev_count::TEXT, 2, '0');
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Correct the already-backfilled 'N/A' rows: same date/sequence portion
-- (still a valid, unique, already-assigned id -- no reason to churn
-- it), just fix the R## suffix back to R01 since these were never
-- really "the same physical unit, revision N."
UPDATE service_requests
SET service_display_id = regexp_replace(service_display_id, '-R\d+$', '-R01')
WHERE (app_sn IS NULL OR app_sn = 'N/A') AND service_display_id ~ '-R\d+$' AND service_display_id NOT LIKE '%-R01';
