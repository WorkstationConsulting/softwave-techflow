# TechFlow — Go-Live Guide
## SoftWave TRT Internal Operations System
### Workstation Consulting®

---

## What You're Deploying

TechFlow is a single-file HTML application (`techflow_standalone.html`) with:
- All UI, logic, and seed data bundled in one file
- In-memory demo data (replaced by Supabase in production)
- 4-digit PIN auth for technicians (demo-grade, production uses Supabase Auth)
- Microsoft SSO button (requires Supabase Azure provider setup)
- Magic link email (requires Supabase SMTP setup)

---

## Step 1 — Create Supabase Project

1. Go to [supabase.com](https://supabase.com) → New Project
2. Name: `techflow-softwave`
3. Region: `US East (N. Virginia)` — closest to Kennesaw, GA
4. Database password: generate a strong one, save it in 1Password or similar
5. Plan: **Free** to start. Upgrade to **Pro ($25/mo)** before hitting 50,000 rows (~year 3)

**Save these from your project dashboard:**
```
Project URL:      https://xxxxxxxxxx.supabase.co
Anon public key:  eyJhbGciOiJ...
Service role key: eyJhbGciOiJ...  ← NEVER expose this client-side
```

---

## Step 2 — Configure Authentication

### 2a. Email (Magic Link)

Dashboard → Authentication → Providers → Email
- Enable: ✅
- Confirm email: ✅
- Secure email change: ✅

**Email restrictions** (only allow @softwavetrt.com):
Dashboard → Authentication → Settings → Allowed email domains:
```
softwavetrt.com
```

### 2b. Microsoft Azure SSO (for admin/management)

Dashboard → Authentication → Providers → Azure

You need an Azure App Registration:

1. Go to [portal.azure.com](https://portal.azure.com)
2. Azure Active Directory → App registrations → New registration
   - Name: `TechFlow SoftWave`
   - Account types: `Accounts in this organizational directory only`
   - Redirect URI: `https://xxxxxxxxxx.supabase.co/auth/v1/callback`
3. After creation, copy:
   - **Application (client) ID**
   - **Directory (tenant) ID**
4. Certificates & secrets → New client secret → copy the **Value**
5. API permissions → Add → Microsoft Graph → `email`, `profile`, `openid`

Back in Supabase → Azure provider:
```
Azure Client ID:     [paste Application ID]
Azure Secret:        [paste client secret Value]
Azure Tenant:        [paste Directory/tenant ID]
```

### 2c. Row Level Security — Restrict to @softwavetrt.com

After running the schema, add this policy to every table:

```sql
-- Only allow authenticated users with softwavetrt.com email
CREATE POLICY "softwavetrt_only" ON public.service_requests
  FOR ALL USING (
    auth.jwt() ->> 'email' LIKE '%@softwavetrt.com'
  );
```

Apply the same pattern to all tables.

---

## Step 3 — Run Database Schema

Go to Supabase → SQL Editor → New query. Run in order:

### 3a. Core Tables

```sql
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

-- Insert special internal accounts
INSERT INTO customers (swid, clinic_name, account_type) VALUES
  (0,    'TRT Stock',  'trt_stock'),
  (9999, 'MTS Hold',  'mts_hold');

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

-- Derived series from app_sn prefix (trigger)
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
  auth_user_id    UUID REFERENCES auth.users(id),  -- links to Supabase auth
  name            TEXT NOT NULL,
  initials        TEXT NOT NULL,
  legacy_code     TEXT,      -- old spreadsheet abbreviation (IN, RA, DC, etc.)
  pin             TEXT,      -- bcrypt hash of 4-digit PIN. NULL for SSO-only users.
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
  app_sn            TEXT NOT NULL REFERENCES applicators(app_sn),
  swid              INTEGER NOT NULL REFERENCES customers(swid),
  clinic_name       TEXT NOT NULL,
  doctor_name       TEXT,
  app_type          TEXT NOT NULL,
  series            TEXT NOT NULL CHECK (series IN ('S_series','100_series','other')),
  priority          TEXT NOT NULL DEFAULT 'regular'
                    CHECK (priority IN ('regular','2_day','overnight','early_am_overnight')),
  status            TEXT NOT NULL DEFAULT 'checked_in'
                    CHECK (status IN (
                      'checked_in','in_progress','pending_qc',
                      'failed_qc','pending_shipping','shipped','voided'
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

-- Type-lock constraint: replacement must match series of original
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

-- Auto-increment SW-XXXX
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
  app_sn                  TEXT NOT NULL,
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

-- Auto-create billing entry on Final QC pass
CREATE OR REPLACE FUNCTION auto_create_billing()
RETURNS TRIGGER AS $$
DECLARE
  sr service_requests%ROWTYPE;
  cust customers%ROWTYPE;
  tech_name TEXT;
BEGIN
  IF NEW.is_final_pass = TRUE AND OLD.is_final_pass = FALSE THEN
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
  AFTER UPDATE ON qc_events
  FOR EACH ROW EXECUTE FUNCTION auto_create_billing();

-- ── AUDIT LOG (insert-only) ─────────────────────────────────────────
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

-- Make audit log truly immutable: no updates, no deletes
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
```

### 3b. Row Level Security

```sql
-- Enable RLS on all tables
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
ALTER TABLE cartridge_shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE mts_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;

-- Read policy: all authenticated @softwavetrt.com users
CREATE OR REPLACE FUNCTION is_softwavetrt_user()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN (auth.jwt() ->> 'email') LIKE '%@softwavetrt.com';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Apply to all tables (repeat for each)
CREATE POLICY "authenticated_softwavetrt" ON customers
  FOR ALL USING (is_softwavetrt_user());

-- Audit log: insert only
CREATE POLICY "audit_insert_only" ON audit_log
  FOR INSERT WITH CHECK (is_softwavetrt_user());
-- No SELECT/UPDATE/DELETE policy = no reads/updates/deletes through API

-- Billing: only billing/admin roles can write
CREATE POLICY "billing_write" ON billing_entries
  FOR ALL USING (
    is_softwavetrt_user() AND (
      SELECT role IN ('billing','admin')
      FROM users WHERE auth_user_id = auth.uid()
    )
  );
```

### 3c. Indexes

```sql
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
```

---

## Step 4 — Insert Seed Users

```sql
-- Insert users (PINs as bcrypt hashes — use bcrypt.hashSync(pin, 10) in your setup script)
-- For initial setup you can store plain text and migrate later
INSERT INTO users (name, initials, legacy_code, pin, role, active, can_room_qc, can_final_qc, color_index) VALUES
  ('Magen',    'MA', 'MS',  '1111', 'tech',    TRUE, FALSE, FALSE, 0),
  ('Isaac',    'IS', 'IN',  '2222', 'tech',    TRUE, FALSE, FALSE, 1),
  ('Terrance', 'TE', 'TS',  '3333', 'tech',    TRUE, FALSE, FALSE, 2),
  ('Nick',     'NI', 'NL',  '4444', 'tech',    TRUE, FALSE, FALSE, 3),
  ('Robert',   'RO', 'RA',  '5555', 'tech',    TRUE, FALSE, FALSE, 4),
  ('Danny',    'DA', 'DC',  '6666', 'tech',    TRUE, FALSE, FALSE, 5),
  ('Jeiden',   'JE', 'JMS', '7777', 'tech',    TRUE, FALSE, FALSE, 6),
  ('Taylor',   'TA', NULL,  '8888', 'admin',   TRUE, TRUE,  FALSE, 7),
  ('Terence',  'TR', 'TS',  '9999', 'admin',   TRUE, TRUE,  FALSE, 8),
  ('Leithan',  'LE', NULL,  '0000', 'billing', TRUE, FALSE, TRUE,  9),
  ('Perry',    'PE', NULL,  '1212', 'tech',    TRUE, TRUE,  TRUE,  10),
  ('Alex',     'AL', NULL,  '3434', 'tech',    TRUE, TRUE,  FALSE, 11),
  ('Kevin',    'KE', NULL,  '1122', 'cs',      TRUE, FALSE, FALSE, 12),
  ('Aiden',    'AI', NULL,  '2233', 'cs',      TRUE, FALSE, FALSE, 13),
  ('Erica',    'ER', NULL,  '3344', 'cs',      TRUE, FALSE, FALSE, 14);
```

---

## Step 5 — Connect TechFlow to Supabase

Open `techflow_standalone.html` and find this block near the top of the `<script>` section:

```javascript
const APP = {
  apiUrl: localStorage.getItem('tf_api_url') || '',
  // ... rest of config
```

Add your Supabase credentials:

```javascript
// ── SUPABASE CONFIG ──────────────────────────────────────
const SUPABASE_URL = 'https://xxxxxxxxxx.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJ...'; // anon public key only

// Initialize Supabase client
// Add this script tag before your main script:
// <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>
const { createClient } = supabase;
const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
```

Then add this CDN import to the `<head>` of the HTML file:
```html
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js"></script>
```

### Swap `api()` function for live calls

The current `demoApi()` function handles all data. Replace with real Supabase calls:

```javascript
// Example: replace demoApi 'list_service_open' case
case 'list_service_open': {
  const { data, error } = await sb
    .from('service_requests')
    .select(`
      *,
      customer:customers(clinic_name, doctor_name),
      tech_user:users(name)
    `)
    .not('status', 'in', '("shipped","voided")')
    .order('checked_in_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return data;
}

// Example: create service request
case 'create_service_request': {
  const { data, error } = await sb
    .from('service_requests')
    .insert(p)
    .select()
    .single();
  if (error) throw error;
  // Also insert audit log entry
  await sb.from('audit_log').insert({
    actor: APP.session.user_id,
    role_at_time: APP.session.role,
    category: 'work',
    action: 'Unit checked in',
    request_id: data.request_id,
    app_sn: data.app_sn,
    swid: data.swid,
    entity_type: 'service_request',
    entity_id: data.request_id
  });
  return data;
}
```

---

## Step 6 — Set Up Supabase Auth in TechFlow

Add this to the script, after the Supabase client is initialized:

```javascript
// ── SUPABASE AUTH HANDLERS ─────────────────────────────────────────

// Microsoft SSO (replaces the stub in initMicrosoftSSO)
async function initMicrosoftSSO() {
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'azure',
    options: {
      scopes: 'email profile openid',
      redirectTo: window.location.origin + window.location.pathname
    }
  });
  if (error) toast('Sign-in error: ' + error.message);
}

// Magic link (replaces sendMagicLink stub)
async function sendMagicLink() {
  const email = document.getElementById('lsEmailInput').value.trim();
  const status = document.getElementById('lsEmailStatus');
  if (!email.endsWith('@softwavetrt.com')) {
    status.style.color = '#B91C1C';
    status.textContent = 'Access restricted to @softwavetrt.com accounts.';
    return;
  }
  const { error } = await sb.auth.signInWithOtp({ email });
  if (error) {
    status.style.color = '#B91C1C';
    status.textContent = error.message;
  } else {
    status.style.color = '#047857';
    status.textContent = 'Check your inbox — link sent to ' + email;
  }
}

// Listen for auth state changes (SSO + magic link callbacks)
sb.auth.onAuthStateChange(async (event, session) => {
  if (event === 'SIGNED_IN' && session) {
    // Look up user record by email
    const { data: userRecord } = await sb
      .from('users')
      .select('*')
      .eq('auth_user_id', session.user.id)
      .single();
    if (userRecord) {
      lsStopChars();
      document.getElementById('loginScreen').style.display = 'none';
      startSession(userRecord, userRecord.color_index);
    } else {
      toast('Account not found. Contact your admin.');
      await sb.auth.signOut();
    }
  }
  if (event === 'SIGNED_OUT') {
    document.getElementById('loginScreen').style.display = 'grid';
    buildLoginScreen();
    lsInitChars();
  }
});

// Check for existing session on load
const { data: { session } } = await sb.auth.getSession();
if (session) {
  // User is already logged in from a previous session
  // onAuthStateChange will fire SIGNED_IN
}
```

---

## Step 7 — Deploy

### Option A — Netlify (simplest, free)

1. Create account at [netlify.com](https://netlify.com)
2. New site → Deploy manually
3. Drag and drop `techflow_standalone.html` renamed to `index.html`
4. Site settings → Domain → Custom domain: `ops.softwavetrt.com` (or similar)

**Environment considerations:**
- The file is self-contained — no build step needed
- All secrets (Supabase anon key) are in the file itself — the anon key is safe to expose client-side (it's public by design). Never put the service role key in the frontend.

### Option B — Vercel

```bash
npm i -g vercel
echo '{}' > vercel.json
vercel --prod
# Follow prompts, deploy index.html
```

### Option C — Your own server / SoftWave intranet

Just serve the single HTML file from any web server. It's a static file — no Node.js or server-side runtime needed.

---

## Step 8 — Connect Auth Users to TechFlow User Records

When a team member first signs in via Microsoft SSO or magic link, their `auth.users` record is created but has no matching TechFlow `users` record. Run this once per person:

```sql
-- Link Taylor's SSO account to her TechFlow user record
UPDATE users
SET auth_user_id = (
  SELECT id FROM auth.users WHERE email = 'taylor@softwavetrt.com'
)
WHERE name = 'Taylor';

-- Repeat for each SSO user (admins, billing, CS)
-- Technicians who use PIN only don't need auth_user_id set
```

---

## Step 9 — Google Drive PDF Archive (Optional but Recommended)

When a recharge sheet PDF is generated, auto-upload to a designated Drive folder:

```javascript
// After PDF is generated in generateMtsPdf():
async function uploadPdfToDrive(pdfBlob, filename) {
  // Requires Google Drive API access
  // Set up in: console.cloud.google.com → APIs → Drive API
  // Or use: Make (Integromat) / Zapier webhook triggered by Supabase insert on recharge_sheets
  // Webhook payload: { sheet_id, request_id, app_sn, completed_at }
}
```

Simplest approach: **Supabase Edge Function** triggered on `recharge_sheets` insert with `status = 'complete'` → uploads to Drive via Google Drive API.

---

## Step 10 — Google Sheets Accounting Sync

Supabase → Database → Webhooks → Create:
- Table: `billing_entries`
- Events: INSERT
- URL: your Make/Zapier webhook URL
- Payload: all fields from billing_entries

The webhook appends a new row to the accounting Google Sheet whenever a billing entry is created (on Final QC pass).

---

## Summary — What's Live After These Steps

| Feature | Status |
|---------|--------|
| Character login screen | ✅ Live in current HTML |
| Workstation Consulting branding | ✅ Live in current HTML |
| Technician PIN auth | ✅ Demo-mode, connects to Supabase after Step 6 |
| Microsoft SSO (admin/management) | ⚙ Requires Steps 2b + 6 |
| Magic link email | ⚙ Requires Steps 2a + 6 |
| Full Supabase database | ⚙ Requires Steps 1–4 |
| Live data (vs demo seed) | ⚙ Requires Step 5 |
| Deployment URL | ⚙ Requires Step 7 |
| Auth → User record linking | ⚙ Requires Step 8 |
| PDF auto-archive to Drive | ⚙ Optional, Step 9 |
| Accounting Sheets sync | ⚙ Optional, Step 10 |

---

## Immediate Next Actions (In Order)

1. **Today:** Create Supabase project, run schema SQL, insert seed users
2. **Today:** Add Supabase CDN script + credentials to HTML file, test PIN auth against live DB
3. **This week:** Set up Microsoft Azure app registration, configure SSO in Supabase
4. **This week:** Deploy to Netlify with custom domain
5. **Before go-live:** Link SSO users (Taylor, Terence, Leithan, CS team) to user records
6. **After go-live:** Migrate historical data from spreadsheets using the CSV import scripts

---

## Data Migration (Historical Spreadsheet Import)

When ready to migrate:

```sql
-- Import from normalized CSV exports
-- 1. customers.csv → customers table
\COPY customers FROM 'customers.csv' CSV HEADER;

-- 2. applicators.csv → applicators table
\COPY applicators FROM 'applicators.csv' CSV HEADER;

-- 3. service_requests.csv (from billing + master tracking)
\COPY service_requests FROM 'service_requests.csv' CSV HEADER;
```

Known data prep required before import:
- Normalize app SNs (OP15500690 → OP155000690)
- Map tech initials to user_ids (IN→Isaac, RA→Robert, etc.)
- Resolve unknown codes: SO, KH, SF (ask Taylor/Terence)
- Match clinic names to SWIDs (fuzzy match, manual review)
- Separate billing entries from service requests (join on app_sn + date)

---

*Workstation Consulting® · TechFlow v5 · SoftWave TRT*
