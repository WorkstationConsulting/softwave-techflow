-- Phase 1 of Isaac's 2026-09-08 "Final Service Event, Billing, Final QC
-- & Ad-Hoc Logic" redesign. Audited first (per his own §14): the hard,
-- risky part already exists -- billing_entries.request_id is already a
-- real UNIQUE FK to service_requests(request_id), so BillingEntries are
-- already found/deduped by service job, never by serial/clinic/SWID.
-- What's actually missing is billing_status/final_qc_status/billing_type
-- as real, stored, queryable columns -- today these concepts only exist
-- implicitly (a row existing at all means QC passed; the export computes
-- a "billing_status" client-side from service_requests every time,
-- nothing stored on billing_entries itself).
--
-- Deliberately additive and non-behavior-changing: every EXISTING row
-- was created by auto_create_billing() firing on a real qc_events
-- is_final_pass=true event (the only way a row gets created at all), so
-- every one of them genuinely already passed Final QC -- backfilling
-- final_qc_status='PASSED', billing_status='READY' for all of them is
-- the true history, not a guess. billing_type is derived from the
-- already-joined service_requests row's real clinic_name/work_done,
-- same classification logic used consistently elsewhere this session.
ALTER TABLE billing_entries
  ADD COLUMN IF NOT EXISTS billing_status text NOT NULL DEFAULT 'READY',
  ADD COLUMN IF NOT EXISTS final_qc_status text NOT NULL DEFAULT 'NOT_REQUIRED',
  ADD COLUMN IF NOT EXISTS billing_type text NOT NULL DEFAULT 'CUSTOMER_SERVICE';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'billing_entries_billing_status_check') THEN
    ALTER TABLE billing_entries ADD CONSTRAINT billing_entries_billing_status_check
      CHECK (billing_status = ANY (ARRAY['READY','WAITING_FINAL_QC','WAITING_CORRECTION','NEEDS_REVIEW','EXPORTED']));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'billing_entries_final_qc_status_check') THEN
    ALTER TABLE billing_entries ADD CONSTRAINT billing_entries_final_qc_status_check
      CHECK (final_qc_status = ANY (ARRAY['PASSED','PENDING','FAILED','NOT_REQUIRED']));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'billing_entries_billing_type_check') THEN
    ALTER TABLE billing_entries ADD CONSTRAINT billing_entries_billing_type_check
      CHECK (billing_type = ANY (ARRAY['CUSTOMER_SERVICE','CUSTOMER_REPLACEMENT','CUSTOMER_NEW_APP','CUSTOMER_UPGRADE','TRT_STOCK_SERVICE']));
  END IF;
END $$;

-- Backfill every existing row -- all of them genuinely already passed QC
-- (see comment above), so final_qc_status/billing_status are uniform.
-- billing_type alone needs the real service_requests data to classify.
UPDATE billing_entries be
SET final_qc_status = 'PASSED', billing_status = 'READY',
    billing_type = CASE
      WHEN sr.clinic_name = 'TRT Stock' THEN 'TRT_STOCK_SERVICE'
      WHEN sr.work_done IN ('REPLACEMENT','REPAIR-REPLACEMENT','REPLACEMENT FOR APP NOT HERE') THEN 'CUSTOMER_REPLACEMENT'
      WHEN sr.work_done = 'UPGRADE TO' THEN 'CUSTOMER_UPGRADE'
      WHEN sr.work_done = 'NEW APP' THEN 'CUSTOMER_NEW_APP'
      ELSE 'CUSTOMER_SERVICE'
    END
FROM service_requests sr
WHERE sr.request_id = be.request_id;

-- auto_create_billing() (migration 1) now populates these 3 columns at
-- creation time going forward, same classification the backfill above
-- used -- CREATE OR REPLACE, not a new trigger, so this can't create a
-- second billing_entries row or disturb the existing UNIQUE(request_id)/
-- ON CONFLICT DO NOTHING safeguard at all.
CREATE OR REPLACE FUNCTION auto_create_billing()
RETURNS TRIGGER AS $$
DECLARE
  sr service_requests%ROWTYPE;
  cust customers%ROWTYPE;
  tech_name TEXT;
  b_type TEXT;
BEGIN
  IF NEW.is_final_pass = TRUE AND (TG_OP = 'INSERT' OR OLD.is_final_pass = FALSE) THEN
    SELECT * INTO sr FROM service_requests WHERE request_id = NEW.request_id;
    SELECT * INTO cust FROM customers WHERE swid = sr.swid;
    SELECT name INTO tech_name FROM users WHERE user_id = sr.technician;
    b_type := CASE
      WHEN sr.clinic_name = 'TRT Stock' THEN 'TRT_STOCK_SERVICE'
      WHEN sr.work_done IN ('REPLACEMENT','REPAIR-REPLACEMENT','REPLACEMENT FOR APP NOT HERE') THEN 'CUSTOMER_REPLACEMENT'
      WHEN sr.work_done = 'UPGRADE TO' THEN 'CUSTOMER_UPGRADE'
      WHEN sr.work_done = 'NEW APP' THEN 'CUSTOMER_NEW_APP'
      ELSE 'CUSTOMER_SERVICE'
    END;
    INSERT INTO billing_entries (
      request_id, swid, customer_id_stacey, clinic_name, doctor_name,
      app_type, app_sn, work_done, replacement_sn,
      customer_reported_shock, actual_shock_count, parts_replaced,
      tech_notes, technician, cartridges_sent, cartridge_notes,
      billing_created_by, billing_status, final_qc_status, billing_type
    ) VALUES (
      sr.request_id, sr.swid, cust.customer_id_stacey, sr.clinic_name, sr.doctor_name,
      sr.app_type, sr.app_sn, sr.work_done, sr.replacement_sn,
      sr.customer_reported_shock, sr.actual_shock_count, sr.parts_replaced,
      sr.tech_notes, tech_name, COALESCE(sr.cartridges_sent,'0'), sr.cartridge_notes,
      NEW.performed_by, 'READY', 'PASSED', b_type
    ) ON CONFLICT (request_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
