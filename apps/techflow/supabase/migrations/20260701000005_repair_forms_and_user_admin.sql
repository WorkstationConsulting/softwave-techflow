-- Repair / MTS log (Distributor Complaint Form) — existed in the UI, never
-- had a real table. Free-text customer/device fields since a repair record
-- can be logged before/without a formal service_request existing yet.
CREATE TABLE repair_forms (
  repair_id         TEXT PRIMARY KEY,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  record_date       DATE NOT NULL DEFAULT CURRENT_DATE,
  app_sn            TEXT,
  device_sn         TEXT,
  cart1             TEXT,
  cart2             TEXT,
  customer_name     TEXT,
  fault             TEXT,
  reason            TEXT,
  error_code        TEXT,
  reproducible      TEXT,
  in_use            TEXT,
  shocks            TEXT,
  additional_info   TEXT,
  repair_attempt    TEXT,
  repair_notes      TEXT,
  parts_list        JSONB DEFAULT '[]',
  further_analysis  TEXT,
  sent_mts          TEXT,
  mts_date          DATE,
  parts_sent_mts    TEXT,
  filters_sent      TEXT,
  units_sent        TEXT,
  notes             TEXT,
  tech              UUID REFERENCES users(user_id),
  status            TEXT NOT NULL DEFAULT 'Repair in Progress',
  created_by        UUID REFERENCES users(user_id)
);

CREATE SEQUENCE repair_form_seq START 1;
CREATE OR REPLACE FUNCTION generate_repair_form_id() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.repair_id IS NULL OR NEW.repair_id = '' THEN
    NEW.repair_id := 'RF-' || LPAD(nextval('repair_form_seq')::TEXT, 3, '0');
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER trg_repair_form_id BEFORE INSERT ON repair_forms FOR EACH ROW EXECUTE FUNCTION generate_repair_form_id();

ALTER TABLE repair_forms ENABLE ROW LEVEL SECURITY;
CREATE POLICY "authenticated_softwavetrt" ON repair_forms FOR ALL USING (is_softwavetrt_user());

-- Sets a technician's PIN server-side, bcrypt-hashed, without the hash ever
-- reaching the client. Used by Team Management (add/edit staff) — that
-- screen was previously local-only and never touched the real users table.
CREATE OR REPLACE FUNCTION admin_set_user_pin(p_user_id UUID, p_pin TEXT)
RETURNS VOID AS $$
BEGIN
  UPDATE users SET pin = extensions.crypt(p_pin, extensions.gen_salt('bf')) WHERE user_id = p_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

GRANT EXECUTE ON FUNCTION admin_set_user_pin(UUID, TEXT) TO authenticated;
