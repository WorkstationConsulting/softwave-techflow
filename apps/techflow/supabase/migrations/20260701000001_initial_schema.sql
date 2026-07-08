-- TechFlow — Initial schema
-- SoftWave TRT internal operations system. Provisions the full Postgres schema:
-- customers, applicators, users, service_requests, recharge sheets, QC events,
-- billing, audit log (immutable), void/correction records, cartridge shipments,
-- tickets, announcements, MTS events, priority alerts, and complaints.
--
-- Verified against the live production database on 2026-07-07 — constraints
-- and triggers here reflect fixes made after real-world use surfaced gaps in
-- the original design (see inline notes), not the original draft.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ── CUSTOMERS ──────────────────────────────────────────────────────
CREATE TABLE customers (
  swid            INTEGER PRIMARY KEY,
  customer_id_stacey TEXT,
  clinic_name     TEXT NOT NULL,
  doctor_name     TEXT,
  address         TEXT,
  phone           TEXT,
  email           TEXT,
  account_type    TEXT NOT NULL DEFAULT 'clinic'
                  CHECK (account_type IN ('clinic','trt_stock','mts_hold')),
  status          TEXT NOT NULL DEFAULT 'active'
                  CHECK (status IN ('active','inactive')),
  notes           TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Special internal accounts required by core business logic
INSERT INTO customers (swid, clinic_name, account_type) VALUES
  (0,    'TRT Stock',  'trt_stock'),
  (9999, 'MTS Hold',  'mts_hold'),
  (1,    '(Unlogged — no SWID on check-in)', 'clinic');

-- ── APPLICATORS ────────────────────────────────────────────────────
CREATE TABLE applicators (
  app_sn                  TEXT PRIMARY KEY,
  app_type                TEXT NOT NULL,
  series                  TEXT NOT NULL
                          CHECK (series IN ('S_series','100_series','other')),
  current_customer_swid   INTEGER REFERENCES customers(swid),
  status                  TEXT NOT NULL DEFAULT 'in_service'
                          CHECK (status IN ('in_service','trt_stock','at_mts','retired','in_transit')),
  recharge_count          INTEGER NOT NULL DEFAULT 0,
  recharge_date           DATE,
  electrode_sn            TEXT,
  notes                   TEXT,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  retired_at              TIMESTAMPTZ,
  retired_by              UUID REFERENCES auth.users(id)
);

-- Derived series from app_sn prefix (medical requirement: S-series and
-- 100-series applicators are never interchangeable)
CREATE OR REPLACE FUNCTION set_app_series()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.app_sn LIKE 'OP155S%' THEN
    NEW.series := 'S_series';
  ELSIF NEW.app_sn LIKE 'OP155%' THEN
    NEW.series := '100_series';
  ELSE
    NEW.series := 'other';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_app_series
  BEFORE INSERT OR UPDATE ON applicators
  FOR EACH ROW EXECUTE FUNCTION set_app_series();

-- ── USERS (mirrors Supabase auth.users) ────────────────────────────
CREATE TABLE users (
  user_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id    UUID REFERENCES auth.users(id),  -- links to Supabase auth (SSO/magic-link staff)
  name            TEXT NOT NULL,
  initials        TEXT NOT NULL,
  legacy_code     TEXT,      -- old spreadsheet abbreviation (IN, RA, DC, etc.)
  pin             TEXT,      -- bcrypt hash of 4-digit PIN — attribution only, NOT the security boundary
  role            TEXT NOT NULL
                  CHECK (role IN ('tech','admin','billing','cs')),
  active          BOOLEAN NOT NULL DEFAULT TRUE,
  can_room_qc     BOOLEAN NOT NULL DEFAULT FALSE,
  can_final_qc    BOOLEAN NOT NULL DEFAULT FALSE,
  can_stage_ship  BOOLEAN NOT NULL DEFAULT FALSE,
  color_index     INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deactivated_at  TIMESTAMPTZ,
  deactivated_by  UUID REFERENCES users(user_id)
);

-- ── SERVICE REQUESTS (Work Orders) ─────────────────────────────────
CREATE TABLE service_requests (
  request_id        TEXT PRIMARY KEY,   -- SW-XXXX
  app_sn            TEXT REFERENCES applicators(app_sn), -- nullable: REPLACEMENT FOR APP NOT HERE has no unit on file yet
  swid              INTEGER NOT NULL REFERENCES customers(swid),
  clinic_name       TEXT NOT NULL,
  doctor_name       TEXT,
  app_type          TEXT NOT NULL,
  series            TEXT NOT NULL CHECK (series IN ('S_series','100_series','other')),
  priority          TEXT NOT NULL DEFAULT 'regular'
                    CHECK (priority IN ('regular','2_day','overnight','early_am_overnight','pickup')),
  -- Two-stage QC workflow (Room QC then Final QC) needs distinct pending states,
  -- not one generic "pending_qc"
  status            TEXT NOT NULL DEFAULT 'checked_in'
                    CHECK (status IN (
                      'checked_in','in_progress','pending_qc','pending_room_qc',
                      'pending_final_qc','failed_qc','pending_shipping','shipped','voided'
                    )),
  checked_in_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  checked_in_by     UUID NOT NULL REFERENCES users(user_id),
  technician        UUID REFERENCES users(user_id),
  grabbed_at        TIMESTAMPTZ,
  work_done         TEXT CHECK (work_done IN (
                      'REFURB','REPAIR','REPAIR-REFURB','REPAIR-REPLACEMENT',
                      'REPAIR-SENT TO MTS','SCRAP','RETURN TO STOCK','NEW APP',
                      'BAD CHIP','REPLACEMENT','REPLACEMENT FOR APP NOT HERE',
                      'CHECKED/CLEANED'
                    )),
  customer_reported_shock TEXT,
  actual_shock_count      TEXT,
  parts_replaced          TEXT,
  tech_notes              TEXT,
  replacement_sn          TEXT REFERENCES applicators(app_sn),
  replacement_customer_swid INTEGER REFERENCES customers(swid),
  sent_to_mts             BOOLEAN NOT NULL DEFAULT FALSE,
  mts_event_id            UUID,
  cartridges_sent         TEXT,
  cartridge_notes         TEXT,
  qc_status               TEXT DEFAULT 'pending'
                          CHECK (qc_status IN ('pending','pass','fail')),
  qc_by                   UUID REFERENCES users(user_id),
  qc_at                   TIMESTAMPTZ,
  qc_notes                TEXT,
  voided                  BOOLEAN NOT NULL DEFAULT FALSE,
  voided_at               TIMESTAMPTZ,
  voided_by               UUID REFERENCES users(user_id),
  void_reason             TEXT,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Type-lock constraint: replacement must match series of original (medical
-- requirement, hard constraint at the database level)
CREATE OR REPLACE FUNCTION check_replacement_series()
RETURNS TRIGGER AS $$
DECLARE
  orig_series TEXT;
  repl_series TEXT;
BEGIN
  IF NEW.replacement_sn IS NULL THEN RETURN NEW; END IF;
  SELECT series INTO orig_series FROM applicators WHERE app_sn = NEW.app_sn;
  SELECT series INTO repl_series FROM applicators WHERE app_sn = NEW.replacement_sn;
  IF orig_series <> repl_series THEN
    RAISE EXCEPTION 'Type mismatch: original is % but replacement is %. S-series and 100-series are not interchangeable.',
      orig_series, repl_series;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_type_lock
  BEFORE INSERT OR UPDATE ON service_requests
  FOR EACH ROW EXECUTE FUNCTION check_replacement_series();

CREATE SEQUENCE sw_request_seq START 1000;
CREATE OR REPLACE FUNCTION generate_request_id()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.request_id IS NULL OR NEW.request_id = '' THEN
    NEW.request_id := 'SW-' || LPAD(nextval('sw_request_seq')::TEXT, 4, '0');
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_request_id
  BEFORE INSERT ON service_requests
  FOR EACH ROW EXECUTE FUNCTION generate_request_id();

-- ── RECHARGE SHEETS (DHR) ───────────────────────────────────────────
-- Note: the in-app 17-step recharge sheet UI is not built yet (TechFlow's
-- "Recharge Sheet" nav item intentionally links externally to the separate,
-- already-deployed Recharge Generator app instead — see docs/CLAUDE_CONTEXT.md
-- §16). These tables exist for the eventual request_id <-> recharge_logs link.
CREATE TABLE recharge_sheets (
  sheet_id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id      TEXT NOT NULL REFERENCES service_requests(request_id),
  app_sn          TEXT NOT NULL,
  clinic          TEXT NOT NULL,
  tech            UUID NOT NULL REFERENCES users(user_id),
  series          TEXT NOT NULL CHECK (series IN ('OW100','OW100S')),
  started_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at    TIMESTAMPTZ,
  pdf_generated_at TIMESTAMPTZ,
  status          TEXT NOT NULL DEFAULT 'in_progress'
                  CHECK (status IN ('in_progress','complete','voided')),
  UNIQUE(request_id)  -- one sheet per work order
);

CREATE TABLE recharge_sheet_steps (
  step_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sheet_id        UUID NOT NULL REFERENCES recharge_sheets(sheet_id) ON DELETE CASCADE,
  step_num        INTEGER NOT NULL CHECK (step_num BETWEEN 1 AND 17),
  complete        BOOLEAN NOT NULL DEFAULT FALSE,
  signed_by       UUID REFERENCES users(user_id),
  role_at_signing TEXT,
  signed_at       TIMESTAMPTZ,
  checks          JSONB DEFAULT '[]',
  input_values    JSONB DEFAULT '{}',
  UNIQUE(sheet_id, step_num)
);

-- ── QC EVENTS ──────────────────────────────────────────────────────
CREATE TABLE qc_events (
  qc_event_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id      TEXT NOT NULL REFERENCES service_requests(request_id),
  qc_stage        TEXT NOT NULL DEFAULT 'final' CHECK (qc_stage IN ('room','final')),
  result          TEXT NOT NULL CHECK (result IN ('pass','fail')),
  performed_by    UUID NOT NULL REFERENCES users(user_id),
  performed_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes           TEXT,
  is_final_pass   BOOLEAN NOT NULL DEFAULT FALSE
);

-- ── BILLING ENTRIES ─────────────────────────────────────────────────
CREATE TABLE billing_entries (
  billing_id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id              TEXT NOT NULL UNIQUE REFERENCES service_requests(request_id),
  swid                    INTEGER NOT NULL,
  customer_id_stacey      TEXT,
  clinic_name             TEXT NOT NULL,
  doctor_name             TEXT,
  app_type                TEXT NOT NULL,
  app_sn                  TEXT, -- nullable: REPLACEMENT FOR APP NOT HERE has no unit on file yet
  work_done               TEXT,
  replacement_sn          TEXT,
  customer_reported_shock TEXT,
  actual_shock_count      TEXT,
  parts_replaced          TEXT,
  tech_notes              TEXT,
  technician              TEXT,
  cartridges_sent         TEXT NOT NULL DEFAULT '0',
  cartridge_notes         TEXT,
  refurb_cost             NUMERIC(10,2),
  credit                  NUMERIC(10,2) NOT NULL DEFAULT 0,
  credit_note             TEXT,
  shipping_cost           NUMERIC(10,2),
  shipping_time           TEXT CHECK (shipping_time IN ('2ND DAY','NEXT DAY','OVERNIGHT','GROUND')),
  tracking_number         TEXT,
  sent_out_at             TIMESTAMPTZ,
  label_made_by           UUID REFERENCES users(user_id),
  staged_by               UUID REFERENCES users(user_id),
  in_master               BOOLEAN NOT NULL DEFAULT FALSE,
  backup_sheets           TEXT,
  billing_created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  billing_created_by      UUID NOT NULL REFERENCES users(user_id),
  voided                  BOOLEAN NOT NULL DEFAULT FALSE,
  voided_at               TIMESTAMPTZ,
  voided_by               UUID REFERENCES users(user_id),
  void_reason             TEXT
);

-- Auto-create billing entry on Final QC pass. Fires on INSERT (the normal
-- case — a final-QC-pass event is naturally one row insert with
-- is_final_pass=true) as well as UPDATE, so a plain insert isn't missed.
CREATE OR REPLACE FUNCTION auto_create_billing()
RETURNS TRIGGER AS $$
DECLARE
  sr service_requests%ROWTYPE;
  cust customers%ROWTYPE;
  tech_name TEXT;
BEGIN
  IF NEW.is_final_pass = TRUE AND (TG_OP = 'INSERT' OR OLD.is_final_pass = FALSE) THEN
    SELECT * INTO sr FROM service_requests WHERE request_id = NEW.request_id;
    SELECT * INTO cust FROM customers WHERE swid = sr.swid;
    SELECT name INTO tech_name FROM users WHERE user_id = sr.technician;
    INSERT INTO billing_entries (
      request_id, swid, customer_id_stacey, clinic_name, doctor_name,
      app_type, app_sn, work_done, replacement_sn,
      customer_reported_shock, actual_shock_count, parts_replaced,
      tech_notes, technician, cartridges_sent, cartridge_notes,
      billing_created_by
    ) VALUES (
      sr.request_id, sr.swid, cust.customer_id_stacey, sr.clinic_name, sr.doctor_name,
      sr.app_type, sr.app_sn, sr.work_done, sr.replacement_sn,
      sr.customer_reported_shock, sr.actual_shock_count, sr.parts_replaced,
      sr.tech_notes, tech_name, COALESCE(sr.cartridges_sent,'0'), sr.cartridge_notes,
      NEW.performed_by
    ) ON CONFLICT (request_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_auto_billing
  AFTER INSERT OR UPDATE ON qc_events
  FOR EACH ROW EXECUTE FUNCTION auto_create_billing();

-- ── AUDIT LOG (insert-only, truly immutable) ────────────────────────
CREATE TABLE audit_log (
  log_id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actor           UUID REFERENCES users(user_id),
  role_at_time    TEXT,
  category        TEXT NOT NULL
                  CHECK (category IN ('qc','work','ship','mts','repair','billing','void','system','cart')),
  action          TEXT NOT NULL,
  detail          TEXT,
  request_id      TEXT,
  app_sn          TEXT,
  swid            INTEGER,
  entity_type     TEXT,
  entity_id       UUID
);

-- Make audit log truly immutable: no updates, no deletes, enforced as hard
-- rules (not just RLS) — these override even superuser DELETE/UPDATE.
CREATE RULE audit_no_update AS ON UPDATE TO audit_log DO INSTEAD NOTHING;
CREATE RULE audit_no_delete AS ON DELETE TO audit_log DO INSTEAD NOTHING;

-- ── VOID RECORDS ────────────────────────────────────────────────────
CREATE TABLE void_records (
  void_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  voided_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  voided_by       UUID NOT NULL REFERENCES users(user_id),
  entity_type     TEXT NOT NULL,
  entity_id       TEXT NOT NULL,
  reason_code     TEXT NOT NULL,
  notes           TEXT
);

-- ── CORRECTION RECORDS ───────────────────────────────────────────────
CREATE TABLE correction_records (
  correction_id   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  corrected_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  corrected_by    UUID NOT NULL REFERENCES users(user_id),
  entity_type     TEXT NOT NULL,
  entity_id       TEXT NOT NULL,
  field_name      TEXT NOT NULL,
  original_value  TEXT NOT NULL,
  corrected_value TEXT NOT NULL,
  reason          TEXT NOT NULL
);

-- ── CARTRIDGE SHIPMENTS (standalone) ───────────────────────────────
CREATE TABLE cartridge_shipments (
  cart_shipment_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  swid             INTEGER NOT NULL REFERENCES customers(swid),
  clinic_name      TEXT NOT NULL,
  cart_description TEXT NOT NULL,
  reason           TEXT,
  shipping_speed   TEXT,
  tracking_number  TEXT,
  logged_by        UUID NOT NULL REFERENCES users(user_id),
  logged_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  shipped_at       TIMESTAMPTZ,
  shipped_by       UUID REFERENCES users(user_id),
  notes            TEXT,
  linked_request_id TEXT REFERENCES service_requests(request_id)
);

-- ── TICKETS ─────────────────────────────────────────────────────────
CREATE TABLE tickets (
  ticket_id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  display_id        TEXT UNIQUE,
  type              TEXT NOT NULL CHECK (type IN ('incident','complaint','deviation','followup','note')),
  priority          TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  status            TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','closed')),
  title             TEXT NOT NULL,
  details           TEXT,
  request_id        TEXT REFERENCES service_requests(request_id),
  app_sn            TEXT,
  created_by        UUID NOT NULL REFERENCES users(user_id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  assigned_to       UUID REFERENCES users(user_id),
  due_date          DATE,
  resolved_at       TIMESTAMPTZ,
  resolved_by       UUID REFERENCES users(user_id),
  deviation_step    TEXT,
  deviation_reason  TEXT,
  compliance_impact BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE SEQUENCE ticket_seq START 1000;
CREATE OR REPLACE FUNCTION generate_ticket_id() RETURNS TRIGGER AS $$
BEGIN
  NEW.display_id := 'TKT-' || LPAD(nextval('ticket_seq')::TEXT, 4, '0');
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_ticket_id BEFORE INSERT ON tickets FOR EACH ROW EXECUTE FUNCTION generate_ticket_id();

CREATE TABLE ticket_comments (
  comment_id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id     UUID NOT NULL REFERENCES tickets(ticket_id) ON DELETE CASCADE,
  author        UUID NOT NULL REFERENCES users(user_id),
  body          TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── ANNOUNCEMENTS ────────────────────────────────────────────────────
CREATE TABLE announcements (
  announcement_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  posted_by       UUID NOT NULL REFERENCES users(user_id),
  posted_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  type            TEXT NOT NULL CHECK (type IN ('info','alert','ops')),
  title           TEXT NOT NULL,
  body            TEXT,
  pinned          BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at      TIMESTAMPTZ,
  dismissed       BOOLEAN NOT NULL DEFAULT FALSE,
  ack_by          JSONB DEFAULT '[]'
);

-- ── MTS EVENTS ───────────────────────────────────────────────────────
-- Not yet wired to the frontend (Repair/MTS log screen is still local-only) —
-- table exists so that work can proceed without a schema change.
CREATE TABLE mts_events (
  mts_event_id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id                TEXT NOT NULL REFERENCES service_requests(request_id),
  app_sn                    TEXT NOT NULL REFERENCES applicators(app_sn),
  swid                      INTEGER NOT NULL REFERENCES customers(swid),
  customer_already_replaced BOOLEAN NOT NULL DEFAULT FALSE,
  replacement_request_id    TEXT REFERENCES service_requests(request_id),
  sent_at                   DATE NOT NULL DEFAULT CURRENT_DATE,
  fault_description         TEXT,
  fault_detail              TEXT,
  error_code                TEXT,
  reproducible              BOOLEAN,
  shocks_since_service      INTEGER,
  action_taken_at_swtrt     TEXT,
  repair_attempted          BOOLEAN NOT NULL DEFAULT FALSE,
  parts_requested           JSONB DEFAULT '[]',
  mts_decision              TEXT CHECK (mts_decision IN ('further_analysis','repair','replace','no_fault_found')),
  returned_at               DATE,
  return_app_sn             TEXT,
  return_destination        TEXT CHECK (return_destination IN ('trt_stock','customer')),
  return_request_id         TEXT REFERENCES service_requests(request_id),
  filters_replaced_by_mts   BOOLEAN NOT NULL DEFAULT FALSE,
  units_replaced_by_mts     BOOLEAN NOT NULL DEFAULT FALSE,
  tech_notes                TEXT
);

-- ── PRIORITY ALERTS ──────────────────────────────────────────────────
CREATE TABLE priority_alerts (
  alert_id      TEXT PRIMARY KEY,
  request_id    TEXT REFERENCES service_requests(request_id),
  app_sn        TEXT,
  swid          INTEGER,
  clinic_name   TEXT,
  created_by    UUID REFERENCES users(user_id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  priority_set  TEXT NOT NULL,
  reason        TEXT,
  resolved      BOOLEAN NOT NULL DEFAULT FALSE,
  resolved_at   TIMESTAMPTZ,
  resolved_by   UUID REFERENCES users(user_id)
);

CREATE SEQUENCE alert_seq START 1;
CREATE OR REPLACE FUNCTION generate_alert_id() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.alert_id IS NULL OR NEW.alert_id = '' THEN
    NEW.alert_id := 'ALT-' || LPAD(nextval('alert_seq')::TEXT, 4, '0');
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER trg_alert_id BEFORE INSERT ON priority_alerts FOR EACH ROW EXECUTE FUNCTION generate_alert_id();

-- ── COMPLAINTS (Customer Service dashboard) ─────────────────────────
CREATE TABLE complaints (
  complaint_id      TEXT PRIMARY KEY,
  logged_by         UUID REFERENCES users(user_id),
  logged_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  clinic_name       TEXT,
  app_sn            TEXT,
  request_id        TEXT REFERENCES service_requests(request_id),
  called_by         TEXT,
  complaint_type    TEXT,
  severity          TEXT CHECK (severity IN ('low','medium','high','critical')),
  status            TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
  description       TEXT,
  tech_who_did_work UUID REFERENCES users(user_id),
  action_taken      TEXT,
  resolved_at       TIMESTAMPTZ,
  resolved_by       UUID REFERENCES users(user_id)
);

CREATE SEQUENCE complaint_seq START 1;
CREATE OR REPLACE FUNCTION generate_complaint_id() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.complaint_id IS NULL OR NEW.complaint_id = '' THEN
    NEW.complaint_id := 'CMP-' || LPAD(nextval('complaint_seq')::TEXT, 3, '0');
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER trg_complaint_id BEFORE INSERT ON complaints FOR EACH ROW EXECUTE FUNCTION generate_complaint_id();

-- ── INDEXES ─────────────────────────────────────────────────────────
CREATE INDEX idx_sr_app_sn ON service_requests(app_sn);
CREATE INDEX idx_sr_swid ON service_requests(swid);
CREATE INDEX idx_sr_status ON service_requests(status);
CREATE INDEX idx_sr_technician ON service_requests(technician);
CREATE INDEX idx_sr_checked_in_at ON service_requests(checked_in_at DESC);
CREATE INDEX idx_billing_swid ON billing_entries(swid);
CREATE INDEX idx_billing_tracking ON billing_entries(tracking_number) WHERE tracking_number IS NOT NULL;
CREATE INDEX idx_billing_created ON billing_entries(billing_created_at DESC);
CREATE INDEX idx_app_status ON applicators(status);
CREATE INDEX idx_app_series_status ON applicators(series, status);
CREATE INDEX idx_audit_created ON audit_log(created_at DESC);
CREATE INDEX idx_audit_request ON audit_log(request_id);
CREATE INDEX idx_audit_entity ON audit_log(entity_type, entity_id);

-- ── ROW LEVEL SECURITY ───────────────────────────────────────────────
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE applicators ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE recharge_sheets ENABLE ROW LEVEL SECURITY;
ALTER TABLE recharge_sheet_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE qc_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE ticket_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE cartridge_shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE mts_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE void_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE correction_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE priority_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE complaints ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION is_softwavetrt_user()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN (auth.jwt() ->> 'email') LIKE '%@softwavetrt.com';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE POLICY "authenticated_softwavetrt" ON customers FOR ALL USING (is_softwavetrt_user());
CREATE POLICY "authenticated_softwavetrt" ON applicators FOR ALL USING (is_softwavetrt_user());
CREATE POLICY "authenticated_softwavetrt" ON users FOR ALL USING (is_softwavetrt_user());
CREATE POLICY "authenticated_softwavetrt" ON service_requests FOR ALL USING (is_softwavetrt_user());
CREATE POLICY "authenticated_softwavetrt" ON recharge_sheets FOR ALL USING (is_softwavetrt_user());
CREATE POLICY "authenticated_softwavetrt" ON recharge_sheet_steps FOR ALL USING (is_softwavetrt_user());
CREATE POLICY "authenticated_softwavetrt" ON qc_events FOR ALL USING (is_softwavetrt_user());
CREATE POLICY "authenticated_softwavetrt" ON tickets FOR ALL USING (is_softwavetrt_user());
CREATE POLICY "authenticated_softwavetrt" ON ticket_comments FOR ALL USING (is_softwavetrt_user());
CREATE POLICY "authenticated_softwavetrt" ON cartridge_shipments FOR ALL USING (is_softwavetrt_user());
CREATE POLICY "authenticated_softwavetrt" ON mts_events FOR ALL USING (is_softwavetrt_user());
CREATE POLICY "authenticated_softwavetrt" ON announcements FOR ALL USING (is_softwavetrt_user());
CREATE POLICY "authenticated_softwavetrt" ON void_records FOR ALL USING (is_softwavetrt_user());
CREATE POLICY "authenticated_softwavetrt" ON correction_records FOR ALL USING (is_softwavetrt_user());
CREATE POLICY "authenticated_softwavetrt" ON priority_alerts FOR ALL USING (is_softwavetrt_user());
CREATE POLICY "authenticated_softwavetrt" ON complaints FOR ALL USING (is_softwavetrt_user());

-- Audit log: insert by any authorized staff, readable by any authorized staff,
-- but never updatable/deletable (enforced above by the RULEs, not just this).
CREATE POLICY "audit_insert_only" ON audit_log
  FOR INSERT WITH CHECK (is_softwavetrt_user());
CREATE POLICY "audit_read" ON audit_log
  FOR SELECT USING (is_softwavetrt_user());

-- Billing: only billing/admin roles can write; read follows the general policy
CREATE POLICY "billing_write" ON billing_entries
  FOR ALL USING (
    is_softwavetrt_user() AND (
      SELECT role IN ('billing','admin')
      FROM users WHERE auth_user_id = auth.uid()
    )
  );
