-- Final piece of Isaac's 2026-09-08 "Final Service Event, Billing,
-- Final QC & Ad-Hoc Logic" redesign: "Add a human-readable immutable
-- service_display_id when every Service Job is created... Do not embed
-- technician initials, clinic name, status, Work Performed, or other
-- changeable business data in the ID."
--
-- Audited: request_id (e.g. SW-1234) already IS a real, immutable,
-- human-readable ID -- generated the exact same way this one is
-- (generate_request_id(), a BEFORE INSERT trigger + sequence), already
-- the true primary key/FK everywhere in the schema (not a UUID -- this
-- app never used one for service_requests), and already displayed
-- throughout the app. This column is additive: Isaac's specific
-- requested format (SRV-YYMMDD-####-R##, date-encoded with a per-
-- physical-serial revision count), generated the same trigger way,
-- same sequence pattern as sw_request_seq. request_id remains the real
-- FK/lookup key everywhere -- this is a second, purely cosmetic/
-- reconciliation-facing label, not a replacement for it.
CREATE SEQUENCE IF NOT EXISTS srv_display_seq START 1;

ALTER TABLE service_requests
  ADD COLUMN IF NOT EXISTS service_display_id text UNIQUE;

CREATE OR REPLACE FUNCTION generate_service_display_id()
RETURNS TRIGGER AS $$
DECLARE
  rev_count INTEGER;
BEGIN
  IF NEW.service_display_id IS NULL OR NEW.service_display_id = '' THEN
    -- R## = how many service_requests rows this same physical serial
    -- has had before, including this one -- first-ever appearance is
    -- R01. A null/unknown app_sn (SN-unknown check-ins) can't be
    -- counted meaningfully -- defaults to R01 rather than guessing.
    IF NEW.app_sn IS NOT NULL THEN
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

CREATE TRIGGER trg_service_display_id
  BEFORE INSERT ON service_requests
  FOR EACH ROW EXECUTE FUNCTION generate_service_display_id();

-- Backfill every existing row (same R## logic, computed per-serial in
-- app_sn's first-checked-in-order via checked_in_at -- the sequence
-- number is arbitrary for backfilled rows since there's no real
-- creation-order meaning to preserve for the #### segment, only that
-- it's unique).
DO $$
DECLARE
  r RECORD;
  rev_count INTEGER;
BEGIN
  FOR r IN SELECT request_id, app_sn, checked_in_at FROM service_requests WHERE service_display_id IS NULL ORDER BY checked_in_at ASC LOOP
    IF r.app_sn IS NOT NULL THEN
      -- Count of this serial's rows checked in at or before this one
      -- (tie-broken by request_id so two identical timestamps still get
      -- distinct, deterministic revision numbers) -- this row's own
      -- position in that serial's real check-in order.
      SELECT count(*) INTO rev_count FROM service_requests
        WHERE app_sn = r.app_sn AND (checked_in_at < r.checked_in_at OR (checked_in_at = r.checked_in_at AND request_id <= r.request_id));
    ELSE
      rev_count := 1;
    END IF;
    UPDATE service_requests SET service_display_id =
      'SRV-' || to_char(r.checked_in_at, 'YYMMDD') || '-' || LPAD(nextval('srv_display_seq')::TEXT, 4, '0') || '-R' || LPAD(rev_count::TEXT, 2, '0')
      WHERE request_id = r.request_id;
  END LOOP;
END $$;
