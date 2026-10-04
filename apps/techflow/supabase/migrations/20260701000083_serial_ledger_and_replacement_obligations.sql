-- 2026-10-03. Serial ledger, stock episodes, replacement obligations, serial-scoped QC, shipments,
-- accounting activity, idempotent commands, and the migration/quarantine tooling.
--
-- WHY. One text column (service_requests.clinic_name) is asked to mean four things at once: where a
-- unit is, who it is assigned to, where it came from, and who it is for. So a unit in the TRT Stock
-- pile carries a clinic's name, "Waiting for Replacement" is two lists with one title, and QC,
-- shipping and billing are tangled together. This adds the missing separation as NEW objects.
--
-- SAFE FOR THE OLD APP. Production code does not know these objects, so it cannot be affected.
-- No trigger is added to any existing table. No foreign key points into an existing table
-- (references to service_requests / applicators / current_stock_state are plain text or are only
-- READ by views and report functions), and no existing row is read for write or changed. Nothing
-- here runs by itself and nothing is backfilled by this file: every backfill is a function a person
-- runs deliberately, and every one defaults to a DRY RUN.
--
-- ERRORS carry a stable SQLSTATE:  RP404 not found | RP409 conflict (stale version, race lost,
-- already reserved) | RP422 not allowed (a rule was broken; the message says which one).
--
-- Roll back with 20260701000083_..._ROLLBACK.sql (drops only these objects).

-- ═══ 1. Locations ═══════════════════════════════════════════════════════════════════════════
-- Location is WHERE a unit is. It is not ownership and not assignment.
CREATE TABLE IF NOT EXISTS public.location_kinds (
  kind        text PRIMARY KEY,
  label       text NOT NULL,
  is_physical boolean NOT NULL DEFAULT true
);
INSERT INTO public.location_kinds(kind, label, is_physical) VALUES
  ('CLINIC','At a clinic',true), ('RECEIVING','Receiving',true), ('BENCH','Technician bench',true),
  ('TRT_STOCK','TRT Stock shelf',true), ('MTS','At MTS',true), ('QC_BENCH','QC bench',true),
  ('SHIPPING','Shipping area',true), ('IN_TRANSIT','In transit',true), ('SCRAP','Scrapped',true),
  ('UNKNOWN','Not recorded',false)
ON CONFLICT (kind) DO NOTHING;

-- ═══ 2. The ledger ══════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.serial_events (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_sn         text NOT NULL,
  serial_seq     integer NOT NULL,
  event_type     text NOT NULL CHECK (event_type IN (
                   'RECEIVED','MOVED','STOCK_ENTERED','STOCK_EXITED','RESERVED','RESERVATION_RELEASED',
                   'DISPATCHED','DELIVERED','SERVICE_COMPLETED','QC_RESULT','READINESS_SET',
                   'BACKFILL_STATE','CORRECTION','NOTE')),
  occurred_at    timestamptz NOT NULL DEFAULT now(),   -- when it really happened
  recorded_at    timestamptz NOT NULL DEFAULT now(),   -- when TechFlow was told
  actor          uuid,
  from_location  text REFERENCES public.location_kinds(kind),
  to_location    text REFERENCES public.location_kinds(kind),
  assignment_type text CHECK (assignment_type IS NULL OR assignment_type IN ('TRT_STOCK','CLINIC','UNASSIGNED')),
  assigned_clinic text,
  readiness      text CHECK (readiness IS NULL OR readiness IN
                   ('UNKNOWN','NEEDS_WORK','QC_REQUIRED','READY','HOLD','RETIRED')),
  source_clinic  text,                 -- provenance of THIS movement / stock stay
  request_id     text,                 -- the service record involved (plain text, no FK)
  obligation_id  uuid,
  reason_code    text,
  notes          text,
  command_id     text,                 -- idempotency key of the command that wrote it
  legacy_source  text,                 -- set by backfills so imported facts are never mistaken for live ones
  metadata_version integer NOT NULL DEFAULT 1,
  correction_of  uuid REFERENCES public.serial_events(id),
  UNIQUE (app_sn, serial_seq),
  -- Strict payload per event type: an event that is missing what its type requires cannot be written.
  CONSTRAINT ev_moved_has_target     CHECK (event_type NOT IN ('MOVED','RECEIVED') OR to_location IS NOT NULL),
  CONSTRAINT ev_stock_in_has_reason  CHECK (event_type <> 'STOCK_ENTERED' OR reason_code IS NOT NULL),
  CONSTRAINT ev_stock_out_has_reason CHECK (event_type <> 'STOCK_EXITED' OR reason_code IS NOT NULL),
  CONSTRAINT ev_dispatch_shape       CHECK (event_type <> 'DISPATCHED'
                                            OR (to_location = 'IN_TRANSIT' AND assignment_type = 'CLINIC')),
  CONSTRAINT ev_delivered_shape      CHECK (event_type <> 'DELIVERED' OR to_location = 'CLINIC'),
  CONSTRAINT ev_reservation_no_move  CHECK (event_type NOT IN ('RESERVED','RESERVATION_RELEASED')
                                            OR (obligation_id IS NOT NULL AND to_location IS NULL)),
  CONSTRAINT ev_qc_shape             CHECK (event_type <> 'QC_RESULT' OR (readiness IS NOT NULL AND reason_code IN ('PASS','FAIL'))),
  CONSTRAINT ev_readiness_shape      CHECK (event_type <> 'READINESS_SET' OR readiness IS NOT NULL),
  CONSTRAINT ev_service_shape        CHECK (event_type <> 'SERVICE_COMPLETED' OR request_id IS NOT NULL),
  CONSTRAINT ev_backfill_shape       CHECK (event_type <> 'BACKFILL_STATE' OR legacy_source IS NOT NULL),
  CONSTRAINT ev_note_shape           CHECK (event_type <> 'NOTE' OR notes IS NOT NULL),
  CONSTRAINT ev_correction_shape     CHECK ((event_type = 'CORRECTION') = (correction_of IS NOT NULL)
                                            AND (event_type <> 'CORRECTION' OR reason_code IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS serial_events_command_once
  ON public.serial_events (command_id, event_type, app_sn) WHERE command_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS serial_events_by_serial ON public.serial_events (app_sn, serial_seq DESC);
CREATE INDEX IF NOT EXISTS serial_events_by_correction ON public.serial_events (correction_of) WHERE correction_of IS NOT NULL;
CREATE INDEX IF NOT EXISTS serial_events_by_obligation ON public.serial_events (obligation_id) WHERE obligation_id IS NOT NULL;

-- Append-only. A mistake is fixed by a CORRECTION event that points at it; the original stays.
CREATE OR REPLACE FUNCTION public.serial_events_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'serial_events is append-only: add a CORRECTION event instead of editing or deleting'
    USING ERRCODE = 'RP422';
END $$;
DROP TRIGGER IF EXISTS trg_serial_events_immutable ON public.serial_events;
CREATE TRIGGER trg_serial_events_immutable BEFORE UPDATE OR DELETE ON public.serial_events
  FOR EACH ROW EXECUTE FUNCTION public.serial_events_immutable();

-- The service-work version of a serial. Bumped when real work changes the unit, which makes any
-- earlier QC pass stale.
CREATE TABLE IF NOT EXISTS public.serial_service_versions (
  app_sn          text PRIMARY KEY,
  service_version integer NOT NULL DEFAULT 1,
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- ═══ 3. Stock episodes (a real table, so "one open stay per serial" is enforced by the database) ═
CREATE TABLE IF NOT EXISTS public.stock_episodes (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_sn               text NOT NULL,
  entered_event_id     uuid NOT NULL REFERENCES public.serial_events(id),
  entered_at           timestamptz NOT NULL DEFAULT now(),
  came_from            text,            -- NULL = "origin not recorded". Never guessed.
  source_request_id    text,
  source_obligation_id uuid,
  provenance_note      text,            -- how came_from was established when it was inferred on import
  exited_event_id      uuid REFERENCES public.serial_events(id),
  exited_at            timestamptz,
  CONSTRAINT exit_pair CHECK ((exited_event_id IS NULL) = (exited_at IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS stock_one_open_stay_per_serial
  ON public.stock_episodes (app_sn) WHERE exited_at IS NULL;
CREATE INDEX IF NOT EXISTS stock_episodes_by_serial ON public.stock_episodes (app_sn, entered_at DESC);

-- ═══ 4. Replacement obligations and assignments ═════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.replacement_obligations (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_name         text NOT NULL,
  clinic_swid         integer,
  origin_request_id   text,
  original_sn         text,                     -- nullable on purpose: the unit may never have come in
  original_presence   text NOT NULL DEFAULT 'UNKNOWN'
                        CHECK (original_presence IN ('RECEIVED','EXPECTED_LATER','NOT_EXPECTED','UNKNOWN')),
  original_disposition text NOT NULL DEFAULT 'PENDING'
                        CHECK (original_disposition IN ('PENDING','TRT_STOCK','MTS','SCRAP','RETURN_TO_CLINIC')),
  disposition_event_id uuid REFERENCES public.serial_events(id),
  replacement_kind    text NOT NULL DEFAULT 'UNKNOWN' CHECK (replacement_kind IN ('PERMANENT','TEMPORARY_COVERAGE','UNKNOWN')),
  status              text NOT NULL DEFAULT 'AWAITING_REPLACEMENT'
                        CHECK (status IN ('AWAITING_REPLACEMENT','RESERVED','QC_PENDING','READY_TO_SHIP','FULFILLED','CANCELLED')),
  priority            text,
  reason_code         text,
  requested_at        timestamptz NOT NULL DEFAULT now(),
  fulfilled_at        timestamptz,
  cancelled_at        timestamptz,
  cancel_reason       text,
  created_by          uuid,
  legacy_source       text,
  version             integer NOT NULL DEFAULT 1,
  CONSTRAINT original_or_reason CHECK (original_sn IS NOT NULL OR reason_code IS NOT NULL),
  CONSTRAINT received_needs_serial CHECK (original_presence <> 'RECEIVED' OR original_sn IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS replacement_obligation_one_per_case
  ON public.replacement_obligations (origin_request_id)
  WHERE origin_request_id IS NOT NULL AND status <> 'CANCELLED';
CREATE INDEX IF NOT EXISTS replacement_obligation_open
  ON public.replacement_obligations (status) WHERE status NOT IN ('FULFILLED','CANCELLED');

CREATE TABLE IF NOT EXISTS public.replacement_assignments (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  obligation_id  uuid NOT NULL REFERENCES public.replacement_obligations(id),
  outgoing_sn    text NOT NULL,
  assigned_at    timestamptz NOT NULL DEFAULT now(),
  assigned_by    uuid,
  stock_request_id text,                -- the unit's own existing service record, linked not copied
  released_at    timestamptz,
  released_by    uuid,
  release_reason text,
  completed_at   timestamptz,           -- set on dispatch
  CONSTRAINT release_has_reason CHECK (released_at IS NULL OR release_reason IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS replacement_assignment_one_per_obligation
  ON public.replacement_assignments (obligation_id) WHERE released_at IS NULL AND completed_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS replacement_assignment_one_per_serial
  ON public.replacement_assignments (outgoing_sn) WHERE released_at IS NULL AND completed_at IS NULL;

-- ═══ 5. QC, scoped to one physical serial and one version of its work ═══════════════════════
CREATE TABLE IF NOT EXISTS public.qc_cycles (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_sn              text NOT NULL,
  request_id          text,
  obligation_id       uuid REFERENCES public.replacement_obligations(id),
  purpose             text NOT NULL DEFAULT 'REPLACEMENT_OUTGOING' CHECK (purpose IN ('FINAL','REPLACEMENT_OUTGOING','STOCK_READINESS')),
  service_version     integer NOT NULL,
  requirements_version integer NOT NULL DEFAULT 1,
  -- SoftWave decides where electrical safety applies. Until it is decided: UNRESOLVED, and a pass
  -- then needs an authorised exemption WITH a reason, never a silent skip.
  es_applicability    text NOT NULL DEFAULT 'UNRESOLVED' CHECK (es_applicability IN ('REQUIRED','NOT_REQUIRED','UNRESOLVED')),
  electrical_safety_result text NOT NULL DEFAULT 'PENDING' CHECK (electrical_safety_result IN ('PENDING','PASS','FAIL','EXEMPT','NOT_REQUIRED')),
  es_evidence         jsonb,
  status              text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','IN_PROGRESS','PASSED','FAILED','SUPERSEDED','CANCELLED')),
  requested_at        timestamptz NOT NULL DEFAULT now(),
  requested_by        uuid,
  passed_at           timestamptz,
  passed_by           uuid,
  invalidated_reason  text,
  invalidated_at      timestamptz
);
-- At most one test in progress per serial and purpose; a FAILED or SUPERSEDED one does not block a new one.
CREATE UNIQUE INDEX IF NOT EXISTS qc_one_active_cycle
  ON public.qc_cycles (app_sn, purpose) WHERE status IN ('PENDING','IN_PROGRESS');
CREATE TABLE IF NOT EXISTS public.qc_attempts (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id         uuid NOT NULL REFERENCES public.qc_cycles(id),
  result           text NOT NULL CHECK (result IN ('PASS','FAIL')),
  electrical_ok    boolean,
  exemption_reason text,
  evidence         jsonb,
  actor            uuid,
  at               timestamptz NOT NULL DEFAULT now()
);

-- ═══ 6. Shipments: named physical serials only ══════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.shipments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  method          text NOT NULL CHECK (method IN ('CARRIER','PICKUP','NO_TRACKING')),
  carrier         text,
  tracking_number text,
  status          text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','DISPATCHED')),
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid,
  dispatched_at   timestamptz,
  CONSTRAINT carrier_needs_tracking CHECK (method <> 'CARRIER' OR tracking_number IS NOT NULL)
);
CREATE TABLE IF NOT EXISTS public.shipment_items (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shipment_id       uuid NOT NULL REFERENCES public.shipments(id),
  app_sn            text NOT NULL,          -- required: a shipment without a physical serial cannot exist
  obligation_id     uuid REFERENCES public.replacement_obligations(id),
  assignment_id     uuid REFERENCES public.replacement_assignments(id),
  destination_clinic text NOT NULL,
  dispatch_event_id uuid REFERENCES public.serial_events(id),
  dispatched_at     timestamptz,
  delivered_at      timestamptz,
  UNIQUE (shipment_id, app_sn)
);
CREATE UNIQUE INDEX IF NOT EXISTS shipment_item_once_per_obligation
  ON public.shipment_items (obligation_id) WHERE obligation_id IS NOT NULL;

-- ═══ 7. Accounting activity: a record of what happened, NOT an invoice ═════════════════════
CREATE TABLE IF NOT EXISTS public.accounting_activity (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_event_id  uuid REFERENCES public.serial_events(id),
  request_id       text,
  obligation_id    uuid,
  app_sn           text,
  category         text NOT NULL CHECK (category IN ('CUSTOMER','REPLACEMENT','INTERNAL_STOCK','MTS')),
  activity_kind    text NOT NULL CHECK (activity_kind IN ('SERVICE','FULFILLMENT')),
  billable_decision text NOT NULL DEFAULT 'PENDING' CHECK (billable_decision IN ('PENDING','YES','NO')),
  policy_version   text,
  amount           numeric,                 -- stays NULL until a person decides; never inferred
  currency         text NOT NULL DEFAULT 'USD',
  posting_ref      text,
  correction_of    uuid REFERENCES public.accounting_activity(id),
  decided_by       uuid,
  decided_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  created_by       uuid
);
-- The three ways a double charge could sneak in, each closed by the database:
CREATE UNIQUE INDEX IF NOT EXISTS acct_once_per_service
  ON public.accounting_activity (request_id) WHERE activity_kind = 'SERVICE' AND request_id IS NOT NULL AND correction_of IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS acct_once_per_fulfillment
  ON public.accounting_activity (obligation_id) WHERE activity_kind = 'FULFILLMENT' AND correction_of IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS acct_once_per_event
  ON public.accounting_activity (source_event_id, activity_kind) WHERE source_event_id IS NOT NULL;

-- ═══ 8. Idempotency and the outbox ══════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.command_receipts (
  key          text PRIMARY KEY,
  command      text NOT NULL,
  request_hash text NOT NULL,
  response     jsonb NOT NULL,
  actor        uuid,
  created_at   timestamptz NOT NULL DEFAULT now()
);
-- Written in the SAME transaction as the change, so a downstream consumer can never see a change
-- that was rolled back, nor miss one that committed. dedupe_key makes a repeat harmless.
CREATE TABLE IF NOT EXISTS public.outbox (
  id           bigserial PRIMARY KEY,
  topic        text NOT NULL,
  dedupe_key   text NOT NULL UNIQUE,
  payload      jsonb NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

-- ═══ 9. Migration support: mapping and quarantine ═══════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.legacy_map (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legacy_table   text NOT NULL,
  legacy_id      text NOT NULL,
  canonical_kind text NOT NULL,
  canonical_id   text NOT NULL,
  evidence       text NOT NULL,
  confidence     text NOT NULL CHECK (confidence IN ('HIGH','MEDIUM','LOW')),
  batch          text NOT NULL,
  reviewer       uuid,
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (legacy_table, legacy_id, canonical_kind)
);
CREATE TABLE IF NOT EXISTS public.migration_quarantine (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legacy_table text NOT NULL,
  legacy_id    text NOT NULL,
  app_sn       text,
  reason       text NOT NULL CHECK (reason IN ('NEAR_DUPLICATE_SERIAL','MALFORMED_SERIAL','CONFLICTING_STATE','SELF_LINK','AMBIGUOUS_LINK')),
  detail       text,
  batch        text NOT NULL,
  status       text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','RESOLVED')),
  resolution   text,
  resolved_by  uuid,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (legacy_table, legacy_id, reason)
);

-- One switch for the whole shop. 'off' = the live screens do not record into the ledger (the default).
-- Flip it with one line, and flip it back with one line:
--   update public.ledger_settings set value = 'on'  where key = 'mirror';
--   update public.ledger_settings set value = 'off' where key = 'mirror';
CREATE TABLE IF NOT EXISTS public.ledger_settings (
  key        text PRIMARY KEY,
  value      text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.ledger_settings(key, value) VALUES ('mirror', 'off') ON CONFLICT (key) DO NOTHING;

-- ═══ 10. Row-level security, same convention as every other table ═══════════════════════════
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['location_kinds','serial_events','serial_service_versions','stock_episodes',
      'replacement_obligations','replacement_assignments','qc_cycles','qc_attempts','shipments','shipment_items',
      'accounting_activity','command_receipts','outbox','legacy_map','migration_quarantine','ledger_settings']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname='authenticated_softwavetrt') THEN
      EXECUTE format('CREATE POLICY "authenticated_softwavetrt" ON public.%I FOR ALL USING (is_softwavetrt_user())', t);
    END IF;
  END LOOP;
END $$;

-- ═══ 11. Derived read models (views cannot drift from the ledger) ═══════════════════════════
-- An event is "effective" unless a later CORRECTION points at it.
CREATE OR REPLACE VIEW public.serial_current_state WITH (security_invoker = true) AS
SELECT s.app_sn,
       COALESCE(loc.to_location, 'UNKNOWN')            AS location,
       COALESCE(asg.assignment_type, 'UNASSIGNED')     AS assignment_type,
       asg.assigned_clinic                             AS assigned_clinic,
       COALESCE(rd.readiness, 'UNKNOWN')               AS readiness,
       s.version                                       AS version,
       s.last_event_at                                 AS last_event_at
FROM (SELECT app_sn, max(serial_seq) AS version, max(recorded_at) AS last_event_at
        FROM public.serial_events GROUP BY app_sn) s
LEFT JOIN LATERAL (
  SELECT e.to_location FROM public.serial_events e
   WHERE e.app_sn = s.app_sn AND e.to_location IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.serial_events c WHERE c.correction_of = e.id)
   ORDER BY e.serial_seq DESC LIMIT 1) loc ON true
LEFT JOIN LATERAL (
  SELECT e.assignment_type, e.assigned_clinic FROM public.serial_events e
   WHERE e.app_sn = s.app_sn AND e.assignment_type IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.serial_events c WHERE c.correction_of = e.id)
   ORDER BY e.serial_seq DESC LIMIT 1) asg ON true
LEFT JOIN LATERAL (
  SELECT e.readiness FROM public.serial_events e
   WHERE e.app_sn = s.app_sn AND e.readiness IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.serial_events c WHERE c.correction_of = e.id)
   ORDER BY e.serial_seq DESC LIMIT 1) rd ON true;

-- A service record, read for what it IS: whose work, in what context, and who it was for.
CREATE OR REPLACE VIEW public.service_records_v WITH (security_invoker = true) AS
SELECT s.request_id, s.app_sn, s.clinic_name, s.status, s.work_done, s.technician, s.work_completed_at,
       CASE
         WHEN upper(coalesce(s.work_done,'')) = 'REPAIR-SENT TO MTS' THEN 'MTS'
         WHEN lower(btrim(coalesce(s.clinic_name,''))) LIKE '%trt%stock%' THEN 'INTERNAL_STOCK'
         WHEN coalesce(s.replacement_sn,'') = '' AND served.request_id IS NOT NULL THEN 'INTERNAL_STOCK'
         ELSE 'CUSTOMER'
       END AS service_context,
       served.clinic_name AS served_clinic,
       served.request_id  AS served_request_id
FROM public.service_requests s
LEFT JOIN LATERAL (
  SELECT x.request_id, x.clinic_name FROM public.service_requests x
   WHERE x.voided IS NOT TRUE AND x.request_id <> s.request_id AND x.outgoing_service_job_id = s.request_id
   ORDER BY x.request_id LIMIT 1) served ON true
WHERE s.voided IS NOT TRUE;

-- The one stock list: where it is, who it is assigned to, whether it can ship, where it came from.
CREATE OR REPLACE VIEW public.stock_read_model WITH (security_invoker = true) AS
SELECT st.app_sn,
       st.location, st.assignment_type, st.readiness,
       ep.came_from, ep.entered_at AS since,
       ep.provenance_note,
       res.clinic_name AS reserved_for, res.id AS reserved_obligation_id,
       lw.work_done AS last_work, lw.work_completed_at AS last_work_at
FROM public.serial_current_state st
LEFT JOIN public.stock_episodes ep ON ep.app_sn = st.app_sn AND ep.exited_at IS NULL
LEFT JOIN LATERAL (
  SELECT o.id, o.clinic_name FROM public.replacement_assignments a
    JOIN public.replacement_obligations o ON o.id = a.obligation_id
   WHERE a.outgoing_sn = st.app_sn AND a.released_at IS NULL AND a.completed_at IS NULL LIMIT 1) res ON true
LEFT JOIN LATERAL (
  SELECT r.work_done, r.work_completed_at FROM public.service_requests r
   WHERE r.voided IS NOT TRUE AND upper(btrim(r.app_sn)) = st.app_sn
   ORDER BY r.work_completed_at DESC NULLS LAST LIMIT 1) lw ON true
WHERE st.location = 'TRT_STOCK';

-- The one replacements list: one row per obligation, with the blocker and the next action spelled out.
CREATE OR REPLACE VIEW public.replacements_workspace WITH (security_invoker = true) AS
SELECT o.id, o.clinic_name, o.clinic_swid, o.priority, o.requested_at,
       (current_date - o.requested_at::date) AS age_days,
       o.original_sn, o.original_presence, o.original_disposition,
       COALESCE(os.location, CASE WHEN o.original_sn IS NULL THEN NULL ELSE 'UNKNOWN' END) AS original_location,
       a.outgoing_sn, o.status, o.version, o.origin_request_id,
       CASE o.status
         WHEN 'AWAITING_REPLACEMENT' THEN 'No replacement unit assigned yet'
         WHEN 'RESERVED'             THEN 'Needs work before it can be tested'
         WHEN 'QC_PENDING'           THEN 'Waiting for the test (including electrical safety)'
         WHEN 'READY_TO_SHIP'        THEN NULL
         ELSE NULL END AS blocker,
       CASE o.status
         WHEN 'AWAITING_REPLACEMENT' THEN 'Assign a replacement unit'
         WHEN 'RESERVED'             THEN 'Finish the work on ' || COALESCE(a.outgoing_sn, 'the unit')
         WHEN 'QC_PENDING'           THEN 'Record the test for ' || COALESCE(a.outgoing_sn, 'the unit')
         WHEN 'READY_TO_SHIP'        THEN 'Scan ' || COALESCE(a.outgoing_sn, 'the unit') || ' and ship'
         ELSE NULL END AS next_action
FROM public.replacement_obligations o
LEFT JOIN public.replacement_assignments a ON a.obligation_id = o.id AND a.released_at IS NULL AND a.completed_at IS NULL
LEFT JOIN public.serial_current_state os ON os.app_sn = o.original_sn
WHERE o.status NOT IN ('FULFILLED','CANCELLED');

-- ═══ 12. Internal helpers ═══════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public._sn(p text) RETURNS text LANGUAGE sql IMMUTABLE AS
  $$ SELECT NULLIF(upper(btrim(p)), '') $$;

CREATE OR REPLACE FUNCTION public._rp_fail(p_code text, p_msg text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '%', p_msg USING ERRCODE = p_code; END $$;

-- WHO may do what. Capability-based (never a person's name), read from the existing users table:
--   work        admin, tech, billing           record movements, cases, assignments, tests requested
--   qc          admin, or can_final_qc / can_room_qc   record a test result
--   ship        admin, or can_stage_ship       create and dispatch shipments, confirm delivery
--   manage      admin, billing                 cancel a case, decide whether something is billable
--   admin       admin                          correct the ledger
-- Every command names the person doing it. An inactive or view-only user can do none of it.
-- (Same trust model as the rest of the app: the person is the one who entered their own password on this
-- workstation; the database checks what that person is allowed to do, not who is physically at the keyboard.)
-- RP403 = not permitted.
CREATE OR REPLACE FUNCTION public._require(p_actor uuid, p_cap text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE u record; ok boolean;
BEGIN
  IF p_actor IS NULL THEN PERFORM public._rp_fail('RP403', 'who is doing this must be recorded'); END IF;
  SELECT role, active, view_only, can_final_qc, can_room_qc, can_stage_ship INTO u FROM public.users WHERE user_id = p_actor;
  IF NOT FOUND OR NOT COALESCE(u.active, false) THEN PERFORM public._rp_fail('RP403', 'that user is not active'); END IF;
  IF COALESCE(u.view_only, false) THEN PERFORM public._rp_fail('RP403', 'a view-only user cannot change records'); END IF;
  ok := CASE p_cap
          WHEN 'work'   THEN u.role IN ('admin','tech','billing')
          WHEN 'qc'     THEN u.role = 'admin' OR COALESCE(u.can_final_qc, false) OR COALESCE(u.can_room_qc, false)
          WHEN 'ship'   THEN u.role = 'admin' OR COALESCE(u.can_stage_ship, false)
          WHEN 'manage' THEN u.role IN ('admin','billing')
          WHEN 'admin'  THEN u.role = 'admin'
          ELSE false END;
  IF NOT ok THEN PERFORM public._rp_fail('RP403', 'your account is not allowed to do this (' || p_cap || ')'); END IF;
END $$;


CREATE OR REPLACE FUNCTION public._receipt_replay(p_key text, p_command text, p_hash text) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE r public.command_receipts;
BEGIN
  IF p_key IS NULL OR btrim(p_key) = '' THEN PERFORM public._rp_fail('RP422', 'an idempotency key is required'); END IF;
  -- A retry that arrives while the first attempt is still running waits here, then finds the saved answer and
  -- returns it, instead of colliding on the receipt table.
  PERFORM pg_advisory_xact_lock(hashtextextended('rk:' || p_key, 0));
  SELECT * INTO r FROM public.command_receipts WHERE key = p_key;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF r.command <> p_command OR r.request_hash <> p_hash THEN
    PERFORM public._rp_fail('RP409', 'this idempotency key was already used for a different request');
  END IF;
  RETURN r.response || jsonb_build_object('replayed', true);
END $$;

CREATE OR REPLACE FUNCTION public._receipt_save(p_key text, p_command text, p_hash text, p_response jsonb, p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.command_receipts(key, command, request_hash, response, actor)
  VALUES (p_key, p_command, p_hash, p_response, p_actor);
  RETURN p_response;
END $$;

CREATE OR REPLACE FUNCTION public._outbox(p_topic text, p_dedupe text, p_payload jsonb) RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.outbox(topic, dedupe_key, payload) VALUES (p_topic, p_dedupe, p_payload) ON CONFLICT (dedupe_key) DO NOTHING
$$;

CREATE OR REPLACE FUNCTION public._serial_lock(p_sn text) RETURNS void LANGUAGE sql AS
  $$ SELECT pg_advisory_xact_lock(hashtextextended(public._sn(p_sn), 0)) $$;

CREATE OR REPLACE FUNCTION public._append_event(
  p_sn text, p_type text, p_actor uuid,
  p_to text DEFAULT NULL, p_assignment text DEFAULT NULL, p_clinic text DEFAULT NULL,
  p_readiness text DEFAULT NULL, p_source_clinic text DEFAULT NULL, p_request_id text DEFAULT NULL,
  p_obligation uuid DEFAULT NULL, p_reason text DEFAULT NULL, p_notes text DEFAULT NULL,
  p_command text DEFAULT NULL, p_legacy text DEFAULT NULL, p_occurred timestamptz DEFAULT NULL,
  p_correction_of uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v_from text; v_seq integer; v_id uuid;
BEGIN
  PERFORM public._serial_lock(p_sn);
  SELECT location INTO v_from FROM public.serial_current_state WHERE app_sn = public._sn(p_sn);
  SELECT COALESCE(max(serial_seq), 0) + 1 INTO v_seq FROM public.serial_events WHERE app_sn = public._sn(p_sn);
  INSERT INTO public.serial_events(app_sn, serial_seq, event_type, occurred_at, actor, from_location, to_location,
         assignment_type, assigned_clinic, readiness, source_clinic, request_id, obligation_id, reason_code, notes,
         command_id, legacy_source, correction_of)
  VALUES (public._sn(p_sn), v_seq, p_type, COALESCE(p_occurred, now()), p_actor,
          CASE WHEN p_to IS NOT NULL THEN COALESCE(v_from, 'UNKNOWN') END, p_to,
          p_assignment, p_clinic, p_readiness, p_source_clinic, p_request_id, p_obligation, p_reason, p_notes,
          p_command, p_legacy, p_correction_of)
  RETURNING id INTO v_id;
  RETURN v_id;
END $$;

-- Opens / closes a stock stay. Under the per-serial lock; the unique index is the backstop.
CREATE OR REPLACE FUNCTION public._stock_open(p_sn text, p_event uuid, p_source_clinic text, p_request text, p_obligation uuid,
                                              p_at timestamptz DEFAULT NULL, p_note text DEFAULT NULL) RETURNS boolean
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.stock_episodes WHERE app_sn = public._sn(p_sn) AND exited_at IS NULL) THEN RETURN false; END IF;
  INSERT INTO public.stock_episodes(app_sn, entered_event_id, entered_at, came_from, source_request_id, source_obligation_id, provenance_note)
  VALUES (public._sn(p_sn), p_event, COALESCE(p_at, now()), p_source_clinic, p_request, p_obligation, p_note);
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public._stock_close(p_sn text, p_event uuid) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE n integer;
BEGIN
  UPDATE public.stock_episodes SET exited_event_id = p_event, exited_at = now()
   WHERE app_sn = public._sn(p_sn) AND exited_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n > 0;
END $$;

CREATE OR REPLACE FUNCTION public._service_version(p_sn text) RETURNS integer LANGUAGE sql STABLE AS
  $$ SELECT COALESCE((SELECT service_version FROM public.serial_service_versions WHERE app_sn = public._sn(p_sn)), 1) $$;

-- ═══ 13. Movement ═══════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.serial_move(
  p_key text, p_sn text, p_to text, p_reason text DEFAULT NULL, p_expected_version integer DEFAULT NULL,
  p_actor uuid DEFAULT NULL, p_notes text DEFAULT NULL, p_occurred timestamptz DEFAULT NULL,
  p_source_clinic text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; st public.serial_current_state; v_ev uuid; v_x uuid; v_sn text := public._sn(p_sn);
BEGIN
  PERFORM public._require(p_actor, 'work');
  v_hash := md5(concat_ws('|', v_sn, p_to, p_reason, p_expected_version, p_occurred, p_source_clinic));
  v_replay := public._receipt_replay(p_key, 'serial_move', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_sn IS NULL THEN PERFORM public._rp_fail('RP422', 'a serial is required'); END IF;
  IF p_to NOT IN ('CLINIC','RECEIVING','BENCH','TRT_STOCK','MTS','QC_BENCH','SHIPPING','SCRAP','UNKNOWN') THEN
    PERFORM public._rp_fail('RP422', 'cannot move a unit to ' || COALESCE(p_to, 'nothing') ||
      CASE WHEN p_to = 'IN_TRANSIT' THEN ' directly: dispatching a replacement does that' ELSE '' END);
  END IF;
  PERFORM public._serial_lock(v_sn);
  SELECT * INTO st FROM public.serial_current_state WHERE app_sn = v_sn;
  IF p_expected_version IS NOT NULL AND COALESCE(st.version, 0) <> p_expected_version THEN
    PERFORM public._rp_fail('RP409', 'this unit changed since you loaded it (version ' || COALESCE(st.version, 0) || ', you had ' || p_expected_version || ')');
  END IF;
  IF COALESCE(st.location, 'UNKNOWN') = p_to THEN PERFORM public._rp_fail('RP422', v_sn || ' is already recorded at ' || p_to); END IF;
  -- Late history must not overwrite where the unit is now. A movement dated before the latest one we
  -- already hold is refused here; it is recorded as a note or fixed with a correction instead.
  IF p_occurred IS NOT NULL AND EXISTS (SELECT 1 FROM public.serial_events e
       WHERE e.app_sn = v_sn AND e.to_location IS NOT NULL AND e.occurred_at > p_occurred
         AND NOT EXISTS (SELECT 1 FROM public.serial_events c WHERE c.correction_of = e.id)) THEN
    PERFORM public._rp_fail('RP409', 'this movement is dated before ' || v_sn || '''s latest recorded movement: add it as a note, or correct the later one');
  END IF;
  -- A unit reserved for a customer must not be sent somewhere it cannot be shipped from.
  IF p_to IN ('SCRAP','MTS','CLINIC') AND EXISTS (SELECT 1 FROM public.replacement_assignments
        WHERE outgoing_sn = v_sn AND released_at IS NULL AND completed_at IS NULL) THEN
    PERFORM public._rp_fail('RP409', v_sn || ' is reserved for a customer: release the reservation before sending it to ' || p_to);
  END IF;
  IF COALESCE(st.location, '') = 'TRT_STOCK' THEN
    v_x := public._append_event(v_sn, 'STOCK_EXITED', p_actor, p_reason => COALESCE(p_reason, 'MOVED'), p_command => p_key);
    PERFORM public._stock_close(v_sn, v_x);
  END IF;
  v_ev := public._append_event(v_sn, 'MOVED', p_actor, p_to => p_to, p_reason => p_reason, p_notes => p_notes,
                               p_command => p_key, p_occurred => p_occurred);
  IF p_to = 'TRT_STOCK' THEN
    v_x := public._append_event(v_sn, 'STOCK_ENTERED', p_actor, p_source_clinic => p_source_clinic,
                                p_reason => COALESCE(p_reason, 'MOVED_INTO_STOCK'), p_command => p_key);
    PERFORM public._stock_open(v_sn, v_x, p_source_clinic, NULL, NULL);
  END IF;
  RETURN public._receipt_save(p_key, 'serial_move', v_hash,
    jsonb_build_object('ok', true, 'event_id', v_ev, 'serial', v_sn, 'from', COALESCE(st.location, 'UNKNOWN'), 'to', p_to), p_actor);
END $$;

-- Fix a mistake without erasing it: the wrong event stays, and stops counting.
CREATE OR REPLACE FUNCTION public.serial_correct(
  p_key text, p_event_id uuid, p_reason text, p_to_location text DEFAULT NULL, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; e public.serial_events; v_new uuid; v_res jsonb;
BEGIN
  PERFORM public._require(p_actor, 'admin');
  v_hash := md5(concat_ws('|', p_event_id, p_reason, p_to_location));
  v_replay := public._receipt_replay(p_key, 'serial_correct', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_reason IS NULL OR btrim(p_reason) = '' THEN PERFORM public._rp_fail('RP422', 'a correction needs a reason'); END IF;
  SELECT * INTO e FROM public.serial_events WHERE id = p_event_id;
  IF NOT FOUND THEN PERFORM public._rp_fail('RP404', 'no such event'); END IF;
  IF EXISTS (SELECT 1 FROM public.serial_events WHERE correction_of = p_event_id) THEN
    PERFORM public._rp_fail('RP409', 'that event has already been corrected');
  END IF;
  v_new := public._append_event(e.app_sn, 'CORRECTION', p_actor, p_to => p_to_location, p_reason => p_reason,
                                p_command => p_key, p_correction_of => p_event_id);
  v_res := jsonb_build_object('ok', true, 'event_id', v_new, 'corrects', p_event_id);
  RETURN public._receipt_save(p_key, 'serial_correct', v_hash, v_res, p_actor);
END $$;

-- ═══ 14. Obligations ════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.rep_create_obligation(
  p_key text, p_clinic_name text, p_origin_request_id text, p_original_sn text DEFAULT NULL,
  p_original_presence text DEFAULT 'UNKNOWN', p_reason text DEFAULT NULL, p_clinic_swid integer DEFAULT NULL,
  p_priority text DEFAULT NULL, p_kind text DEFAULT 'UNKNOWN', p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; o public.replacement_obligations; v_sn text := public._sn(p_original_sn); v_res jsonb;
BEGIN
  PERFORM public._require(p_actor, 'work');
  v_hash := md5(concat_ws('|', p_clinic_name, p_origin_request_id, v_sn, p_original_presence, p_reason, p_clinic_swid, p_kind));
  v_replay := public._receipt_replay(p_key, 'rep_create_obligation', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_clinic_name IS NULL OR btrim(p_clinic_name) = '' THEN PERFORM public._rp_fail('RP422', 'a clinic is required'); END IF;
  IF v_sn IS NULL AND (p_reason IS NULL OR btrim(p_reason) = '') THEN
    PERFORM public._rp_fail('RP422', 'with no original serial, say why (the unit never came in, is expected later, ...)');
  END IF;
  IF p_original_presence = 'RECEIVED' AND v_sn IS NULL THEN PERFORM public._rp_fail('RP422', 'a received original needs its serial'); END IF;
  IF p_origin_request_id IS NOT NULL THEN
    SELECT * INTO o FROM public.replacement_obligations WHERE origin_request_id = p_origin_request_id AND status <> 'CANCELLED';
    IF FOUND THEN
      v_res := jsonb_build_object('ok', true, 'existing', true, 'obligation_id', o.id, 'status', o.status, 'version', o.version);
      RETURN public._receipt_save(p_key, 'rep_create_obligation', v_hash, v_res, p_actor);
    END IF;
  END IF;
  -- No job number to go by (typed in by hand): the same open case again means the same clinic AND the same unit,
  -- or, when the clinic's unit never came in, the same clinic AND the same stated reason. Return that case, do not make a twin.
  IF p_origin_request_id IS NULL THEN
    SELECT * INTO o FROM public.replacement_obligations
     WHERE status NOT IN ('FULFILLED', 'CANCELLED') AND lower(btrim(clinic_name)) = lower(btrim(p_clinic_name))
       AND ((v_sn IS NOT NULL AND original_sn = v_sn)
         OR (v_sn IS NULL AND original_sn IS NULL AND origin_request_id IS NULL AND COALESCE(reason_code, '') = COALESCE(p_reason, '')))
     ORDER BY requested_at LIMIT 1;
    IF FOUND THEN
      v_res := jsonb_build_object('ok', true, 'existing', true, 'obligation_id', o.id, 'status', o.status, 'version', o.version);
      RETURN public._receipt_save(p_key, 'rep_create_obligation', v_hash, v_res, p_actor);
    END IF;
  END IF;
  BEGIN
    INSERT INTO public.replacement_obligations(clinic_name, clinic_swid, origin_request_id, original_sn, original_presence,
           replacement_kind, priority, reason_code, created_by)
    VALUES (btrim(p_clinic_name), p_clinic_swid, p_origin_request_id, v_sn, p_original_presence,
            COALESCE(p_kind, 'UNKNOWN'), p_priority, p_reason, p_actor)
    RETURNING * INTO o;
  EXCEPTION WHEN unique_violation THEN
    SELECT * INTO o FROM public.replacement_obligations WHERE origin_request_id = p_origin_request_id AND status <> 'CANCELLED';
    v_res := jsonb_build_object('ok', true, 'existing', true, 'obligation_id', o.id, 'status', o.status, 'version', o.version);
    RETURN public._receipt_save(p_key, 'rep_create_obligation', v_hash, v_res, p_actor);
  END;
  PERFORM public._outbox('obligation.created', 'obligation.created:' || o.id, jsonb_build_object('obligation_id', o.id, 'clinic', o.clinic_name));
  v_res := jsonb_build_object('ok', true, 'existing', false, 'obligation_id', o.id, 'status', o.status, 'version', o.version);
  RETURN public._receipt_save(p_key, 'rep_create_obligation', v_hash, v_res, p_actor);
END $$;

CREATE OR REPLACE FUNCTION public.rep_receive_original(
  p_key text, p_obligation_id uuid, p_sn text, p_actor uuid DEFAULT NULL, p_occurred timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; o public.replacement_obligations; v_sn text := public._sn(p_sn); v_ev uuid; v_res jsonb;
BEGIN
  PERFORM public._require(p_actor, 'work');
  v_hash := md5(concat_ws('|', p_obligation_id, v_sn, p_occurred));
  v_replay := public._receipt_replay(p_key, 'rep_receive_original', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO o FROM public.replacement_obligations WHERE id = p_obligation_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public._rp_fail('RP404', 'no such replacement obligation'); END IF;
  IF v_sn IS NULL THEN PERFORM public._rp_fail('RP422', 'a serial is required'); END IF;
  IF o.original_sn IS NOT NULL AND o.original_sn <> v_sn THEN
    PERFORM public._rp_fail('RP422', 'this case expects ' || o.original_sn || ', not ' || v_sn || ': correct the case first');
  END IF;
  v_ev := public._append_event(v_sn, 'RECEIVED', p_actor, p_to => 'RECEIVING', p_assignment => 'CLINIC', p_clinic => o.clinic_name,
                               p_source_clinic => o.clinic_name, p_obligation => p_obligation_id, p_command => p_key, p_occurred => p_occurred);
  UPDATE public.replacement_obligations SET original_sn = v_sn, original_presence = 'RECEIVED', version = version + 1 WHERE id = o.id RETURNING * INTO o;
  v_res := jsonb_build_object('ok', true, 'event_id', v_ev, 'obligation_id', o.id, 'status', o.status, 'version', o.version);
  RETURN public._receipt_save(p_key, 'rep_receive_original', v_hash, v_res, p_actor);
END $$;

CREATE OR REPLACE FUNCTION public.rep_return_original_to_stock(
  p_key text, p_obligation_id uuid, p_expected_version integer DEFAULT NULL, p_confirm_present boolean DEFAULT false,
  p_readiness text DEFAULT 'NEEDS_WORK', p_source_request_id text DEFAULT NULL, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; o public.replacement_obligations; st public.serial_current_state; v_m uuid; v_s uuid; v_res jsonb;
BEGIN
  PERFORM public._require(p_actor, 'work');
  v_hash := md5(concat_ws('|', p_obligation_id, p_expected_version, p_confirm_present, p_readiness, p_source_request_id));
  v_replay := public._receipt_replay(p_key, 'rep_return_original_to_stock', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_readiness NOT IN ('UNKNOWN','NEEDS_WORK','QC_REQUIRED','READY','HOLD') THEN
    PERFORM public._rp_fail('RP422', 'readiness must be one of UNKNOWN, NEEDS_WORK, QC_REQUIRED, READY, HOLD');
  END IF;
  SELECT * INTO o FROM public.replacement_obligations WHERE id = p_obligation_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public._rp_fail('RP404', 'no such replacement obligation'); END IF;
  IF p_expected_version IS NOT NULL AND o.version <> p_expected_version THEN PERFORM public._rp_fail('RP409', 'this case changed since you loaded it'); END IF;
  IF o.original_sn IS NULL THEN PERFORM public._rp_fail('RP422', 'there is no original serial to put into stock'); END IF;
  IF o.original_presence <> 'RECEIVED' THEN PERFORM public._rp_fail('RP422', 'the original has not been received: it cannot go into stock yet'); END IF;
  PERFORM public._serial_lock(o.original_sn);
  SELECT * INTO st FROM public.serial_current_state WHERE app_sn = o.original_sn;
  IF EXISTS (SELECT 1 FROM public.stock_episodes WHERE app_sn = o.original_sn AND exited_at IS NULL) AND COALESCE(st.location, '') = 'TRT_STOCK' THEN
    v_res := jsonb_build_object('ok', true, 'noop', true, 'obligation_id', o.id, 'version', o.version, 'serial', o.original_sn);
    RETURN public._receipt_save(p_key, 'rep_return_original_to_stock', v_hash, v_res, p_actor);
  END IF;
  IF EXISTS (SELECT 1 FROM public.replacement_assignments WHERE outgoing_sn = o.original_sn AND released_at IS NULL AND completed_at IS NULL) THEN
    PERFORM public._rp_fail('RP409', o.original_sn || ' is reserved as another customer''s replacement');
  END IF;
  IF COALESCE(st.location, 'UNKNOWN') IN ('IN_TRANSIT','MTS','CLINIC','SCRAP') THEN
    PERFORM public._rp_fail('RP422', o.original_sn || ' is recorded at ' || st.location || ', not here: it cannot go into stock from there');
  END IF;
  IF COALESCE(st.location, 'UNKNOWN') = 'UNKNOWN' AND NOT p_confirm_present THEN
    PERFORM public._rp_fail('RP422', 'TechFlow has no record of where ' || o.original_sn || ' is: confirm it is physically here');
  END IF;
  v_m := public._append_event(o.original_sn, 'MOVED', p_actor, p_to => 'TRT_STOCK', p_assignment => 'TRT_STOCK', p_clinic => NULL,
                              p_readiness => p_readiness, p_request_id => p_source_request_id, p_obligation => o.id,
                              p_reason => 'RETURN_TO_STOCK', p_command => p_key);
  v_s := public._append_event(o.original_sn, 'STOCK_ENTERED', p_actor, p_source_clinic => o.clinic_name,
                              p_request_id => p_source_request_id, p_obligation => o.id, p_reason => 'RETURN_TO_STOCK', p_command => p_key);
  PERFORM public._stock_open(o.original_sn, v_s, o.clinic_name, p_source_request_id, o.id);
  UPDATE public.replacement_obligations SET original_disposition = 'TRT_STOCK', disposition_event_id = v_m, version = version + 1
   WHERE id = o.id RETURNING * INTO o;
  PERFORM public._outbox('stock.entered', 'stock.entered:' || v_s, jsonb_build_object('serial', o.original_sn, 'came_from', o.clinic_name));
  v_res := jsonb_build_object('ok', true, 'noop', false, 'obligation_id', o.id, 'status', o.status, 'version', o.version,
                              'serial', o.original_sn, 'stock_event_id', v_s);
  RETURN public._receipt_save(p_key, 'rep_return_original_to_stock', v_hash, v_res, p_actor);
END $$;

-- ═══ 15. QC cycles ══════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.qc_request_cycle(
  p_key text, p_sn text, p_purpose text DEFAULT 'REPLACEMENT_OUTGOING', p_obligation_id uuid DEFAULT NULL,
  p_request_id text DEFAULT NULL, p_es_applicability text DEFAULT 'UNRESOLVED', p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; v_sn text := public._sn(p_sn); c public.qc_cycles; st public.serial_current_state; v_res jsonb;
BEGIN
  PERFORM public._require(p_actor, 'work');
  v_hash := md5(concat_ws('|', v_sn, p_purpose, p_obligation_id, p_request_id, p_es_applicability));
  v_replay := public._receipt_replay(p_key, 'qc_request_cycle', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_sn IS NULL THEN PERFORM public._rp_fail('RP422', 'a serial is required: a test belongs to a physical unit'); END IF;
  PERFORM public._serial_lock(v_sn);
  SELECT * INTO c FROM public.qc_cycles WHERE app_sn = v_sn AND purpose = p_purpose AND status IN ('PENDING','IN_PROGRESS');
  IF FOUND THEN
    v_res := jsonb_build_object('ok', true, 'existing', true, 'cycle_id', c.id, 'status', c.status, 'service_version', c.service_version);
    RETURN public._receipt_save(p_key, 'qc_request_cycle', v_hash, v_res, p_actor);
  END IF;
  INSERT INTO public.qc_cycles(app_sn, request_id, obligation_id, purpose, service_version, es_applicability, requested_by)
  VALUES (v_sn, p_request_id, p_obligation_id, p_purpose, public._service_version(v_sn), p_es_applicability, p_actor)
  RETURNING * INTO c;
  SELECT * INTO st FROM public.serial_current_state WHERE app_sn = v_sn;
  IF COALESCE(st.readiness, 'UNKNOWN') NOT IN ('HOLD','RETIRED') THEN
    PERFORM public._append_event(v_sn, 'READINESS_SET', p_actor, p_readiness => 'QC_REQUIRED', p_obligation => p_obligation_id,
                                 p_reason => 'QC_REQUESTED', p_command => p_key);
  END IF;
  v_res := jsonb_build_object('ok', true, 'existing', false, 'cycle_id', c.id, 'status', c.status, 'service_version', c.service_version);
  RETURN public._receipt_save(p_key, 'qc_request_cycle', v_hash, v_res, p_actor);
END $$;

CREATE OR REPLACE FUNCTION public.qc_record_result(
  p_key text, p_cycle_id uuid, p_serial text, p_result text, p_service_version integer,
  p_electrical_ok boolean DEFAULT NULL, p_exemption_reason text DEFAULT NULL, p_evidence jsonb DEFAULT NULL, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; c public.qc_cycles; v_sn text := public._sn(p_serial); v_es text; v_res jsonb; o public.replacement_obligations;
BEGIN
  PERFORM public._require(p_actor, 'qc');
  v_hash := md5(concat_ws('|', p_cycle_id, v_sn, p_result, p_service_version, p_electrical_ok, p_exemption_reason, p_evidence::text));
  v_replay := public._receipt_replay(p_key, 'qc_record_result', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_result NOT IN ('PASS','FAIL') THEN PERFORM public._rp_fail('RP422', 'result must be PASS or FAIL'); END IF;
  SELECT * INTO c FROM public.qc_cycles WHERE id = p_cycle_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public._rp_fail('RP404', 'no such test'); END IF;
  IF c.status NOT IN ('PENDING','IN_PROGRESS') THEN PERFORM public._rp_fail('RP422', 'this test is already ' || lower(c.status) || ': request a new one'); END IF;
  IF c.app_sn <> v_sn THEN
    PERFORM public._rp_fail('RP422', 'this test is for ' || c.app_sn || ', not ' || COALESCE(v_sn, 'no serial') || ': one unit''s test does not count for another');
  END IF;
  PERFORM public._serial_lock(v_sn);
  IF p_service_version IS NULL OR p_service_version <> c.service_version OR c.service_version <> public._service_version(v_sn) THEN
    PERFORM public._rp_fail('RP409', 'the work on ' || v_sn || ' changed since this test was requested: request a new test');
  END IF;
  IF p_result = 'PASS' THEN
    IF c.es_applicability = 'REQUIRED' THEN
      IF COALESCE(p_electrical_ok, false) THEN v_es := 'PASS';
      ELSIF p_exemption_reason IS NOT NULL AND btrim(p_exemption_reason) <> '' THEN v_es := 'EXEMPT';
      ELSE PERFORM public._rp_fail('RP422', 'an electrical safety result is required to pass (or an authorised exemption with a reason)'); END IF;
    ELSIF c.es_applicability = 'NOT_REQUIRED' THEN v_es := 'NOT_REQUIRED';
    ELSE
      IF p_exemption_reason IS NOT NULL AND btrim(p_exemption_reason) <> '' THEN v_es := 'EXEMPT';
      ELSE PERFORM public._rp_fail('RP422', 'whether electrical safety applies is not decided for this unit: pass needs an authorised exemption with a reason'); END IF;
    END IF;
  ELSE v_es := CASE WHEN COALESCE(p_electrical_ok, true) THEN c.electrical_safety_result ELSE 'FAIL' END;
  END IF;
  INSERT INTO public.qc_attempts(cycle_id, result, electrical_ok, exemption_reason, evidence, actor)
  VALUES (c.id, p_result, p_electrical_ok, p_exemption_reason, p_evidence, p_actor);
  UPDATE public.qc_cycles SET status = CASE p_result WHEN 'PASS' THEN 'PASSED' ELSE 'FAILED' END,
         electrical_safety_result = v_es, es_evidence = COALESCE(p_evidence, es_evidence),
         passed_at = CASE WHEN p_result = 'PASS' THEN now() END, passed_by = CASE WHEN p_result = 'PASS' THEN p_actor END
   WHERE id = c.id;
  PERFORM public._append_event(v_sn, 'QC_RESULT', p_actor, p_readiness => CASE p_result WHEN 'PASS' THEN 'READY' ELSE 'NEEDS_WORK' END,
                               p_obligation => c.obligation_id, p_request_id => c.request_id, p_reason => p_result,
                               p_notes => p_exemption_reason, p_command => p_key);
  -- If this unit is the one reserved for a customer, the case follows the test.
  FOR o IN SELECT ob.* FROM public.replacement_obligations ob
             JOIN public.replacement_assignments a ON a.obligation_id = ob.id AND a.released_at IS NULL AND a.completed_at IS NULL
            WHERE a.outgoing_sn = v_sn AND ob.status IN ('RESERVED','QC_PENDING','READY_TO_SHIP') FOR UPDATE OF ob LOOP
    UPDATE public.replacement_obligations SET status = CASE p_result WHEN 'PASS' THEN 'READY_TO_SHIP' ELSE 'RESERVED' END, version = version + 1 WHERE id = o.id;
  END LOOP;
  v_res := jsonb_build_object('ok', true, 'cycle_id', c.id, 'result', p_result, 'electrical_safety', v_es);
  RETURN public._receipt_save(p_key, 'qc_record_result', v_hash, v_res, p_actor);
END $$;

-- Real work changed the unit: every earlier pass for it is stale and the case goes back to "needs work".
CREATE OR REPLACE FUNCTION public.qc_service_changed(p_key text, p_sn text, p_reason text, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; v_sn text := public._sn(p_sn); v_ver integer; n integer; o public.replacement_obligations; v_res jsonb;
BEGIN
  PERFORM public._require(p_actor, 'work');
  v_hash := md5(concat_ws('|', v_sn, p_reason));
  v_replay := public._receipt_replay(p_key, 'qc_service_changed', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_sn IS NULL THEN PERFORM public._rp_fail('RP422', 'a serial is required'); END IF;
  IF p_reason IS NULL OR btrim(p_reason) = '' THEN PERFORM public._rp_fail('RP422', 'say what work changed'); END IF;
  PERFORM public._serial_lock(v_sn);
  INSERT INTO public.serial_service_versions(app_sn, service_version) VALUES (v_sn, 2)
    ON CONFLICT (app_sn) DO UPDATE SET service_version = public.serial_service_versions.service_version + 1, updated_at = now()
  RETURNING service_version INTO v_ver;
  UPDATE public.qc_cycles SET status = 'SUPERSEDED', invalidated_reason = p_reason, invalidated_at = now()
   WHERE app_sn = v_sn AND status IN ('PENDING','IN_PROGRESS','PASSED') AND service_version < v_ver;
  GET DIAGNOSTICS n = ROW_COUNT;
  PERFORM public._append_event(v_sn, 'READINESS_SET', p_actor, p_readiness => 'NEEDS_WORK', p_reason => 'SERVICE_CHANGED', p_notes => p_reason, p_command => p_key);
  FOR o IN SELECT ob.* FROM public.replacement_obligations ob
             JOIN public.replacement_assignments a ON a.obligation_id = ob.id AND a.released_at IS NULL AND a.completed_at IS NULL
            WHERE a.outgoing_sn = v_sn AND ob.status IN ('QC_PENDING','READY_TO_SHIP') FOR UPDATE OF ob LOOP
    UPDATE public.replacement_obligations SET status = 'RESERVED', version = version + 1 WHERE id = o.id;
  END LOOP;
  v_res := jsonb_build_object('ok', true, 'service_version', v_ver, 'superseded_cycles', n);
  RETURN public._receipt_save(p_key, 'qc_service_changed', v_hash, v_res, p_actor);
END $$;

-- ═══ 16. Assign / release / cancel ══════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.rep_assign(
  p_key text, p_obligation_id uuid, p_outgoing_sn text, p_expected_version integer DEFAULT NULL,
  p_swap boolean DEFAULT false, p_stock_request_id text DEFAULT NULL, p_actor uuid DEFAULT NULL,
  p_es_applicability text DEFAULT 'UNRESOLVED')
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; o public.replacement_obligations; st public.serial_current_state; v_out text := public._sn(p_outgoing_sn);
        a public.replacement_assignments; v_status text; v_ev uuid; v_res jsonb;
BEGIN
  PERFORM public._require(p_actor, 'work');
  v_hash := md5(concat_ws('|', p_obligation_id, v_out, p_expected_version, p_swap, p_stock_request_id, p_es_applicability));
  v_replay := public._receipt_replay(p_key, 'rep_assign', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_out IS NULL THEN PERFORM public._rp_fail('RP422', 'choose the unit to send'); END IF;
  SELECT * INTO o FROM public.replacement_obligations WHERE id = p_obligation_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public._rp_fail('RP404', 'no such replacement obligation'); END IF;
  IF p_expected_version IS NOT NULL AND o.version <> p_expected_version THEN PERFORM public._rp_fail('RP409', 'this case changed since you loaded it'); END IF;
  IF o.status IN ('FULFILLED','CANCELLED') THEN PERFORM public._rp_fail('RP422', 'this case is already ' || lower(o.status)); END IF;
  IF o.original_sn IS NOT NULL AND o.original_sn = v_out THEN PERFORM public._rp_fail('RP422', 'a unit cannot be its own replacement'); END IF;
  SELECT * INTO a FROM public.replacement_assignments WHERE obligation_id = o.id AND released_at IS NULL AND completed_at IS NULL FOR UPDATE;
  IF FOUND THEN
    IF a.outgoing_sn = v_out THEN
      v_res := jsonb_build_object('ok', true, 'noop', true, 'obligation_id', o.id, 'status', o.status, 'version', o.version, 'outgoing', v_out);
      RETURN public._receipt_save(p_key, 'rep_assign', v_hash, v_res, p_actor);
    END IF;
    IF NOT p_swap THEN PERFORM public._rp_fail('RP409', 'this case already has ' || a.outgoing_sn || ' reserved: release it or swap'); END IF;
    UPDATE public.replacement_assignments SET released_at = now(), released_by = p_actor, release_reason = 'swapped' WHERE id = a.id;
    PERFORM public._append_event(a.outgoing_sn, 'RESERVATION_RELEASED', p_actor, p_obligation => o.id, p_reason => 'swapped', p_command => p_key);
  END IF;
  PERFORM public._serial_lock(v_out);
  SELECT * INTO st FROM public.serial_current_state WHERE app_sn = v_out;
  IF st.app_sn IS NULL OR st.location <> 'TRT_STOCK' THEN
    PERFORM public._rp_fail('RP422', v_out || ' is not in TRT Stock' || CASE WHEN st.location IS NOT NULL THEN ' (it is at ' || st.location || ')' ELSE ' (TechFlow has no record of it)' END);
  END IF;
  IF st.readiness IN ('HOLD','RETIRED') THEN PERFORM public._rp_fail('RP422', v_out || ' is on ' || st.readiness || ' and cannot be used'); END IF;
  BEGIN
    INSERT INTO public.replacement_assignments(obligation_id, outgoing_sn, assigned_by, stock_request_id) VALUES (o.id, v_out, p_actor, p_stock_request_id);
  EXCEPTION WHEN unique_violation THEN
    PERFORM public._rp_fail('RP409', v_out || ' is already reserved for another case');
  END;
  v_ev := public._append_event(v_out, 'RESERVED', p_actor, p_obligation => o.id, p_request_id => p_stock_request_id, p_reason => 'REPLACEMENT_RESERVED', p_command => p_key);
  -- Status follows the unit's evidence. Existing valid test evidence is REUSED (no new test); work
  -- still needed means RESERVED with a visible blocker; otherwise exactly one test is requested.
  IF st.readiness = 'READY' THEN v_status := 'READY_TO_SHIP';
  ELSIF st.readiness = 'NEEDS_WORK' THEN v_status := 'RESERVED';
  ELSE
    -- never assessed, or already waiting for a test: exactly one test is requested for THIS unit
    v_status := 'QC_PENDING';
    PERFORM public.qc_request_cycle(p_key || ':qc', v_out, 'REPLACEMENT_OUTGOING', o.id, p_stock_request_id, p_es_applicability, p_actor);
  END IF;
  UPDATE public.replacement_obligations SET status = v_status, version = version + 1 WHERE id = o.id RETURNING * INTO o;
  v_res := jsonb_build_object('ok', true, 'noop', false, 'obligation_id', o.id, 'status', o.status, 'version', o.version, 'outgoing', v_out, 'event_id', v_ev);
  RETURN public._receipt_save(p_key, 'rep_assign', v_hash, v_res, p_actor);
END $$;

CREATE OR REPLACE FUNCTION public.rep_release(
  p_key text, p_obligation_id uuid, p_reason text, p_expected_version integer DEFAULT NULL, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; o public.replacement_obligations; a public.replacement_assignments; v_res jsonb;
BEGIN
  PERFORM public._require(p_actor, 'work');
  v_hash := md5(concat_ws('|', p_obligation_id, p_reason, p_expected_version));
  v_replay := public._receipt_replay(p_key, 'rep_release', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_reason IS NULL OR btrim(p_reason) = '' THEN PERFORM public._rp_fail('RP422', 'say why the reservation is being released'); END IF;
  SELECT * INTO o FROM public.replacement_obligations WHERE id = p_obligation_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public._rp_fail('RP404', 'no such replacement obligation'); END IF;
  IF p_expected_version IS NOT NULL AND o.version <> p_expected_version THEN PERFORM public._rp_fail('RP409', 'this case changed since you loaded it'); END IF;
  SELECT * INTO a FROM public.replacement_assignments WHERE obligation_id = o.id AND released_at IS NULL AND completed_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN PERFORM public._rp_fail('RP422', 'nothing is reserved for this case'); END IF;
  UPDATE public.replacement_assignments SET released_at = now(), released_by = p_actor, release_reason = p_reason WHERE id = a.id;
  PERFORM public._append_event(a.outgoing_sn, 'RESERVATION_RELEASED', p_actor, p_obligation => o.id, p_reason => p_reason, p_command => p_key);
  UPDATE public.replacement_obligations SET status = 'AWAITING_REPLACEMENT', version = version + 1 WHERE id = o.id RETURNING * INTO o;
  v_res := jsonb_build_object('ok', true, 'obligation_id', o.id, 'status', o.status, 'version', o.version, 'released', a.outgoing_sn);
  RETURN public._receipt_save(p_key, 'rep_release', v_hash, v_res, p_actor);
END $$;

CREATE OR REPLACE FUNCTION public.rep_cancel(
  p_key text, p_obligation_id uuid, p_reason text, p_expected_version integer DEFAULT NULL, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; o public.replacement_obligations; a public.replacement_assignments; v_res jsonb;
BEGIN
  PERFORM public._require(p_actor, 'manage');
  v_hash := md5(concat_ws('|', p_obligation_id, p_reason, p_expected_version));
  v_replay := public._receipt_replay(p_key, 'rep_cancel', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_reason IS NULL OR btrim(p_reason) = '' THEN PERFORM public._rp_fail('RP422', 'say why this is being cancelled'); END IF;
  SELECT * INTO o FROM public.replacement_obligations WHERE id = p_obligation_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public._rp_fail('RP404', 'no such replacement obligation'); END IF;
  IF p_expected_version IS NOT NULL AND o.version <> p_expected_version THEN PERFORM public._rp_fail('RP409', 'this case changed since you loaded it'); END IF;
  IF o.status IN ('FULFILLED','CANCELLED') THEN PERFORM public._rp_fail('RP422', 'this case is already ' || lower(o.status) || ': a sent replacement is reversed by a return, not a cancel'); END IF;
  SELECT * INTO a FROM public.replacement_assignments WHERE obligation_id = o.id AND released_at IS NULL AND completed_at IS NULL FOR UPDATE;
  IF FOUND THEN
    UPDATE public.replacement_assignments SET released_at = now(), released_by = p_actor, release_reason = 'case cancelled: ' || p_reason WHERE id = a.id;
    PERFORM public._append_event(a.outgoing_sn, 'RESERVATION_RELEASED', p_actor, p_obligation => o.id, p_reason => 'case cancelled', p_command => p_key);
    -- only an UNFINISHED test for this case is no longer needed; finished tests and accounting stay
    UPDATE public.qc_cycles SET status = 'CANCELLED', invalidated_reason = 'case cancelled', invalidated_at = now()
     WHERE obligation_id = o.id AND status IN ('PENDING','IN_PROGRESS');
  END IF;
  UPDATE public.replacement_obligations SET status = 'CANCELLED', cancelled_at = now(), cancel_reason = p_reason, version = version + 1
   WHERE id = o.id RETURNING * INTO o;
  v_res := jsonb_build_object('ok', true, 'obligation_id', o.id, 'status', o.status, 'version', o.version);
  RETURN public._receipt_save(p_key, 'rep_cancel', v_hash, v_res, p_actor);
END $$;

-- ═══ 17. Shipping ═══════════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.ship_create(
  p_key text, p_method text, p_carrier text DEFAULT NULL, p_tracking text DEFAULT NULL, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; s public.shipments; v_res jsonb;
BEGIN
  PERFORM public._require(p_actor, 'ship');
  v_hash := md5(concat_ws('|', p_method, p_carrier, p_tracking));
  v_replay := public._receipt_replay(p_key, 'ship_create', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_method NOT IN ('CARRIER','PICKUP','NO_TRACKING') THEN PERFORM public._rp_fail('RP422', 'method must be CARRIER, PICKUP or NO_TRACKING'); END IF;
  IF p_method = 'CARRIER' AND (p_tracking IS NULL OR btrim(p_tracking) = '') THEN
    PERFORM public._rp_fail('RP422', 'a carrier shipment needs a tracking number (or choose pickup / no tracking)');
  END IF;
  INSERT INTO public.shipments(method, carrier, tracking_number, created_by) VALUES (p_method, p_carrier, NULLIF(btrim(p_tracking), ''), p_actor) RETURNING * INTO s;
  v_res := jsonb_build_object('ok', true, 'shipment_id', s.id, 'method', s.method);
  RETURN public._receipt_save(p_key, 'ship_create', v_hash, v_res, p_actor);
END $$;

-- One item leaving. Internal: the public commands wrap it so a whole shipment is all-or-nothing.
CREATE OR REPLACE FUNCTION public._dispatch_item(
  p_key text, p_shipment_id uuid, p_obligation_id uuid, p_scanned_sn text, p_expected_version integer, p_actor uuid)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE o public.replacement_obligations; a public.replacement_assignments; st public.serial_current_state; v_sn text := public._sn(p_scanned_sn);
        v_ev uuid; v_x uuid; v_item uuid; v_acct uuid;
BEGIN
  SELECT * INTO o FROM public.replacement_obligations WHERE id = p_obligation_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public._rp_fail('RP404', 'no such replacement obligation'); END IF;
  IF p_expected_version IS NOT NULL AND o.version <> p_expected_version THEN PERFORM public._rp_fail('RP409', 'this case changed since you loaded it'); END IF;
  IF o.status = 'FULFILLED' THEN PERFORM public._rp_fail('RP409', 'this replacement has already been sent'); END IF;
  IF o.status <> 'READY_TO_SHIP' THEN PERFORM public._rp_fail('RP422', 'not ready to ship (status ' || o.status || ')'); END IF;
  SELECT * INTO a FROM public.replacement_assignments WHERE obligation_id = o.id AND released_at IS NULL AND completed_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN PERFORM public._rp_fail('RP422', 'no unit is reserved for this case'); END IF;
  IF v_sn IS NULL OR a.outgoing_sn <> v_sn THEN
    PERFORM public._rp_fail('RP422', 'scanned ' || COALESCE(v_sn, 'nothing') || ' but this case is for ' || a.outgoing_sn);
  END IF;
  PERFORM public._serial_lock(v_sn);
  SELECT * INTO st FROM public.serial_current_state WHERE app_sn = v_sn;
  IF COALESCE(st.readiness, 'UNKNOWN') <> 'READY' THEN
    PERFORM public._rp_fail('RP422', v_sn || ' is ' || COALESCE(st.readiness, 'UNKNOWN') || ', not READY: it has no valid test for its current work');
  END IF;
  IF COALESCE(st.location, 'UNKNOWN') NOT IN ('TRT_STOCK','QC_BENCH','SHIPPING') THEN
    PERFORM public._rp_fail('RP422', v_sn || ' is recorded at ' || COALESCE(st.location, 'UNKNOWN') || ': it must be in stock, at QC or at shipping to go out');
  END IF;
  IF EXISTS (SELECT 1 FROM public.stock_episodes WHERE app_sn = v_sn AND exited_at IS NULL) THEN
    v_x := public._append_event(v_sn, 'STOCK_EXITED', p_actor, p_obligation => o.id, p_reason => 'DISPATCHED', p_command => p_key);
    PERFORM public._stock_close(v_sn, v_x);
  END IF;
  v_ev := public._append_event(v_sn, 'DISPATCHED', p_actor, p_to => 'IN_TRANSIT', p_assignment => 'CLINIC', p_clinic => o.clinic_name,
                               p_obligation => o.id, p_reason => 'REPLACEMENT_DISPATCHED', p_command => p_key);
  UPDATE public.replacement_assignments SET completed_at = now() WHERE id = a.id;
  INSERT INTO public.shipment_items(shipment_id, app_sn, obligation_id, assignment_id, destination_clinic, dispatch_event_id, dispatched_at)
  VALUES (p_shipment_id, v_sn, o.id, a.id, o.clinic_name, v_ev, now()) RETURNING id INTO v_item;
  UPDATE public.replacement_obligations SET status = 'FULFILLED', fulfilled_at = now(), version = version + 1 WHERE id = o.id RETURNING * INTO o;
  -- One informational fulfilment activity per obligation. It is NOT a charge and never creates one:
  -- no amount, decision PENDING. The service charge, if any, belongs to the service record.
  INSERT INTO public.accounting_activity(source_event_id, obligation_id, app_sn, category, activity_kind, created_by)
  VALUES (v_ev, o.id, v_sn, 'REPLACEMENT', 'FULFILLMENT', p_actor) ON CONFLICT DO NOTHING;
  PERFORM public._outbox('shipment.dispatched', 'shipment.dispatched:' || v_item, jsonb_build_object('item_id', v_item, 'serial', v_sn, 'to', o.clinic_name));
  RETURN jsonb_build_object('obligation_id', o.id, 'status', o.status, 'version', o.version, 'dispatched', v_sn, 'to', o.clinic_name, 'item_id', v_item);
END $$;

-- Dispatch a whole shipment. items = [{"obligation_id":"...","scanned_sn":"...","expected_version":3}, ...].
-- All-or-nothing: if any item is refused, nothing leaves.
CREATE OR REPLACE FUNCTION public.ship_dispatch(p_key text, p_shipment_id uuid, p_items jsonb, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; s public.shipments; it jsonb; v_out jsonb := '[]'::jsonb; v_res jsonb; v_n integer := 0;
BEGIN
  PERFORM public._require(p_actor, 'ship');
  v_hash := md5(concat_ws('|', p_shipment_id, p_items::text));
  v_replay := public._receipt_replay(p_key, 'ship_dispatch', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO s FROM public.shipments WHERE id = p_shipment_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public._rp_fail('RP404', 'no such shipment'); END IF;
  IF s.status <> 'OPEN' THEN PERFORM public._rp_fail('RP409', 'this shipment has already been dispatched'); END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    PERFORM public._rp_fail('RP422', 'a shipment needs at least one scanned unit');
  END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_n := v_n + 1;
    v_out := v_out || public._dispatch_item(p_key || ':' || v_n, p_shipment_id, (it->>'obligation_id')::uuid, it->>'scanned_sn',
                                            NULLIF(it->>'expected_version','')::integer, p_actor);
  END LOOP;
  UPDATE public.shipments SET status = 'DISPATCHED', dispatched_at = now() WHERE id = p_shipment_id;
  v_res := jsonb_build_object('ok', true, 'shipment_id', p_shipment_id, 'items', v_out);
  RETURN public._receipt_save(p_key, 'ship_dispatch', v_hash, v_res, p_actor);
END $$;

-- Convenience for one unit: creates the shipment and dispatches it in one step.
CREATE OR REPLACE FUNCTION public.rep_dispatch(
  p_key text, p_obligation_id uuid, p_scanned_sn text, p_expected_version integer DEFAULT NULL,
  p_tracking text DEFAULT NULL, p_actor uuid DEFAULT NULL, p_method text DEFAULT 'CARRIER', p_carrier text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; s jsonb; v_res jsonb; r jsonb;
BEGIN
  PERFORM public._require(p_actor, 'ship');
  v_hash := md5(concat_ws('|', p_obligation_id, public._sn(p_scanned_sn), p_expected_version, p_tracking, p_method, p_carrier));
  v_replay := public._receipt_replay(p_key, 'rep_dispatch', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  s := public.ship_create(p_key || ':ship', p_method, p_carrier, p_tracking, p_actor);
  r := public.ship_dispatch(p_key || ':go', (s->>'shipment_id')::uuid,
         jsonb_build_array(jsonb_build_object('obligation_id', p_obligation_id, 'scanned_sn', p_scanned_sn, 'expected_version', p_expected_version)), p_actor);
  v_res := (r->'items'->0) || jsonb_build_object('ok', true, 'shipment_id', s->>'shipment_id');
  RETURN public._receipt_save(p_key, 'rep_dispatch', v_hash, v_res, p_actor);
END $$;

-- Delivery is its own fact. Until it is recorded the unit is "in transit", never "at the clinic".
CREATE OR REPLACE FUNCTION public.ship_confirm_delivery(p_key text, p_item_id uuid, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; i public.shipment_items; st public.serial_current_state; v_ev uuid; v_res jsonb;
BEGIN
  PERFORM public._require(p_actor, 'ship');
  v_hash := md5(concat_ws('|', p_item_id));
  v_replay := public._receipt_replay(p_key, 'ship_confirm_delivery', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO i FROM public.shipment_items WHERE id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public._rp_fail('RP404', 'no such shipment item'); END IF;
  IF i.dispatched_at IS NULL THEN PERFORM public._rp_fail('RP422', 'this item has not been dispatched'); END IF;
  IF i.delivered_at IS NOT NULL THEN PERFORM public._rp_fail('RP409', 'delivery was already confirmed'); END IF;
  PERFORM public._serial_lock(i.app_sn);
  SELECT * INTO st FROM public.serial_current_state WHERE app_sn = i.app_sn;
  IF COALESCE(st.location, '') <> 'IN_TRANSIT' THEN PERFORM public._rp_fail('RP422', i.app_sn || ' is recorded at ' || COALESCE(st.location, 'UNKNOWN') || ', not in transit'); END IF;
  v_ev := public._append_event(i.app_sn, 'DELIVERED', p_actor, p_to => 'CLINIC', p_obligation => i.obligation_id, p_reason => 'DELIVERY_CONFIRMED', p_command => p_key);
  UPDATE public.shipment_items SET delivered_at = now() WHERE id = i.id;
  v_res := jsonb_build_object('ok', true, 'item_id', i.id, 'serial', i.app_sn, 'event_id', v_ev);
  RETURN public._receipt_save(p_key, 'ship_confirm_delivery', v_hash, v_res, p_actor);
END $$;

-- ═══ 18. Accounting activity (separate from QC and from shipping) ═══════════════════════════
-- Completing a service records it, once, whether or not the unit is ever tested or shipped.
CREATE OR REPLACE FUNCTION public.acct_record_service(
  p_key text, p_request_id text, p_app_sn text, p_category text, p_policy_version text DEFAULT NULL, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; v_ev uuid; v_id uuid; v_sn text := public._sn(p_app_sn); v_res jsonb;
BEGIN
  PERFORM public._require(p_actor, 'work');
  v_hash := md5(concat_ws('|', p_request_id, v_sn, p_category, p_policy_version));
  v_replay := public._receipt_replay(p_key, 'acct_record_service', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_request_id IS NULL OR btrim(p_request_id) = '' THEN PERFORM public._rp_fail('RP422', 'a service record is required'); END IF;
  -- Two people completing the same service at once, each with their own key, must not collide on the one-charge-per-service rule:
  -- the second waits, then finds the first one's record and returns it.
  PERFORM pg_advisory_xact_lock(hashtextextended('acct:' || p_request_id, 0));
  IF p_category NOT IN ('CUSTOMER','REPLACEMENT','INTERNAL_STOCK','MTS') THEN PERFORM public._rp_fail('RP422', 'category must be CUSTOMER, REPLACEMENT, INTERNAL_STOCK or MTS'); END IF;
  SELECT id INTO v_id FROM public.accounting_activity WHERE request_id = p_request_id AND activity_kind = 'SERVICE' AND correction_of IS NULL;
  IF FOUND THEN
    v_res := jsonb_build_object('ok', true, 'existing', true, 'activity_id', v_id);
    RETURN public._receipt_save(p_key, 'acct_record_service', v_hash, v_res, p_actor);
  END IF;
  IF v_sn IS NOT NULL THEN
    v_ev := public._append_event(v_sn, 'SERVICE_COMPLETED', p_actor, p_request_id => p_request_id, p_reason => 'SERVICE_COMPLETED', p_command => p_key);
  END IF;
  INSERT INTO public.accounting_activity(source_event_id, request_id, app_sn, category, activity_kind, policy_version, created_by)
  VALUES (v_ev, p_request_id, v_sn, p_category, 'SERVICE', p_policy_version, p_actor) RETURNING id INTO v_id;
  PERFORM public._outbox('accounting.service', 'accounting.service:' || p_request_id, jsonb_build_object('request_id', p_request_id, 'category', p_category));
  v_res := jsonb_build_object('ok', true, 'existing', false, 'activity_id', v_id, 'billable_decision', 'PENDING');
  RETURN public._receipt_save(p_key, 'acct_record_service', v_hash, v_res, p_actor);
END $$;

-- A person decides whether it is billable. Decided once; a change is a new, linked record.
CREATE OR REPLACE FUNCTION public.acct_decide(
  p_key text, p_activity_id uuid, p_decision text, p_policy_version text, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; a public.accounting_activity; v_res jsonb;
BEGIN
  PERFORM public._require(p_actor, 'manage');
  v_hash := md5(concat_ws('|', p_activity_id, p_decision, p_policy_version));
  v_replay := public._receipt_replay(p_key, 'acct_decide', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_decision NOT IN ('YES','NO') THEN PERFORM public._rp_fail('RP422', 'decide YES or NO'); END IF;
  IF p_policy_version IS NULL OR btrim(p_policy_version) = '' THEN PERFORM public._rp_fail('RP422', 'name the policy this decision follows'); END IF;
  SELECT * INTO a FROM public.accounting_activity WHERE id = p_activity_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public._rp_fail('RP404', 'no such accounting activity'); END IF;
  IF a.billable_decision <> 'PENDING' THEN PERFORM public._rp_fail('RP409', 'this was already decided (' || a.billable_decision || '): a change needs a new linked record'); END IF;
  UPDATE public.accounting_activity SET billable_decision = p_decision, policy_version = p_policy_version, decided_by = p_actor, decided_at = now() WHERE id = a.id;
  v_res := jsonb_build_object('ok', true, 'activity_id', a.id, 'billable_decision', p_decision);
  RETURN public._receipt_save(p_key, 'acct_decide', v_hash, v_res, p_actor);
END $$;

-- ═══ 19. History read functions ═════════════════════════════════════════════════════════════
-- One serial's whole story. Corrected events are shown, marked, never hidden.
CREATE OR REPLACE FUNCTION public.serial_timeline(p_sn text)
RETURNS TABLE(serial_seq integer, occurred_at timestamptz, recorded_at timestamptz, event_type text, from_location text, to_location text,
              assignment_type text, assigned_clinic text, source_clinic text, readiness text, request_id text, obligation_id uuid,
              reason_code text, notes text, is_corrected boolean, correction_of uuid, legacy_source text)
LANGUAGE sql STABLE AS $$
  SELECT e.serial_seq, e.occurred_at, e.recorded_at, e.event_type, e.from_location, e.to_location, e.assignment_type, e.assigned_clinic,
         e.source_clinic, e.readiness, e.request_id, e.obligation_id, e.reason_code, e.notes,
         EXISTS (SELECT 1 FROM public.serial_events c WHERE c.correction_of = e.id), e.correction_of, e.legacy_source
    FROM public.serial_events e WHERE e.app_sn = public._sn(p_sn) ORDER BY e.serial_seq DESC
$$;

-- A clinic's side of the ledger: what came in from it and what was sent to it, by event date.
CREATE OR REPLACE FUNCTION public.client_ledger(p_clinic text)
RETURNS TABLE(occurred_at timestamptz, direction text, activity text, app_sn text, obligation_id uuid, request_id text, event_status text)
LANGUAGE sql STABLE AS $$
  -- Everything that happened for this clinic: what came in from it, and every step of what we owe or sent it
  -- (reserved, released, tested, sent, delivered). An event belongs to the clinic by its own clinic fields OR through its case.
  SELECT e.occurred_at,
         CASE WHEN e.event_type IN ('RECEIVED','STOCK_ENTERED') THEN 'IN' ELSE 'OUT' END,
         CASE e.event_type WHEN 'RECEIVED' THEN 'Received from the clinic' WHEN 'STOCK_ENTERED' THEN 'Went into TRT Stock'
              WHEN 'RESERVED' THEN 'Replacement unit reserved' WHEN 'RESERVATION_RELEASED' THEN 'Reservation released'
              WHEN 'QC_RESULT' THEN 'Replacement unit tested: ' || lower(COALESCE(e.reason_code, 'result'))
              WHEN 'DISPATCHED' THEN 'Replacement sent' WHEN 'DELIVERED' THEN 'Replacement delivered' ELSE e.event_type END,
         e.app_sn, e.obligation_id, e.request_id,
         CASE WHEN EXISTS (SELECT 1 FROM public.serial_events c WHERE c.correction_of = e.id) THEN 'corrected' ELSE 'effective' END
    FROM public.serial_events e
   WHERE e.event_type IN ('RECEIVED','STOCK_ENTERED','RESERVED','RESERVATION_RELEASED','QC_RESULT','DISPATCHED','DELIVERED')
     AND (lower(btrim(e.source_clinic)) = lower(btrim(p_clinic)) OR lower(btrim(e.assigned_clinic)) = lower(btrim(p_clinic))
          OR e.obligation_id IN (SELECT o.id FROM public.replacement_obligations o WHERE lower(btrim(o.clinic_name)) = lower(btrim(p_clinic))))
   ORDER BY e.occurred_at DESC, e.serial_seq DESC
$$;

CREATE OR REPLACE FUNCTION public.client_summary(p_clinic text)
RETURNS TABLE(open_obligations integer, awaiting_assignment integer, in_transit_to_clinic integer, delivered_units integer, at_clinic integer)
LANGUAGE sql STABLE AS $$
  SELECT (SELECT count(*)::int FROM public.replacement_obligations o WHERE lower(btrim(o.clinic_name)) = lower(btrim(p_clinic)) AND o.status NOT IN ('FULFILLED','CANCELLED')),
         (SELECT count(*)::int FROM public.replacement_obligations o WHERE lower(btrim(o.clinic_name)) = lower(btrim(p_clinic)) AND o.status = 'AWAITING_REPLACEMENT'),
         (SELECT count(*)::int FROM public.shipment_items i WHERE lower(btrim(i.destination_clinic)) = lower(btrim(p_clinic)) AND i.dispatched_at IS NOT NULL AND i.delivered_at IS NULL),
         (SELECT count(*)::int FROM public.shipment_items i WHERE lower(btrim(i.destination_clinic)) = lower(btrim(p_clinic)) AND i.delivered_at IS NOT NULL),
         (SELECT count(*)::int FROM public.serial_current_state s WHERE s.location = 'CLINIC' AND lower(btrim(s.assigned_clinic)) = lower(btrim(p_clinic)))
$$;

-- ═══ 20. Ingestion, quarantine and backfill: every one is a DRY RUN unless told otherwise ═══
-- What does today's data look like through this model? Writes nothing.
CREATE OR REPLACE FUNCTION public.rep_backfill_report()
RETURNS TABLE(request_id text, clinic_name text, app_sn text, status text, work_done text, classification text, note text)
LANGUAGE sql STABLE AS $$
  SELECT s.request_id, s.clinic_name, s.app_sn, s.status, s.work_done,
    CASE
      WHEN s.status = 'stocked' AND lower(btrim(s.clinic_name)) NOT LIKE '%trt%stock%' THEN 'STOCK_UNIT_WITH_CLINIC_NAME'
      WHEN s.status IN ('waiting_replacement','backlog') AND upper(coalesce(s.work_done,'')) = 'REPAIR-SENT TO MTS' THEN 'WAITING_FOR_MTS_NOT_AN_OBLIGATION'
      WHEN s.status IN ('waiting_replacement','backlog')
           AND upper(coalesce(s.work_done,'')) IN ('REPLACEMENT','REPLACEMENT FOR APP NOT HERE','REPAIR-REPLACEMENT','UPGRADE TO')
           AND coalesce(s.replacement_sn,'') = '' THEN 'OPEN_REPLACEMENT_OBLIGATION'
      ELSE 'NONE'
    END,
    CASE WHEN s.status = 'stocked' AND lower(btrim(s.clinic_name)) NOT LIKE '%trt%stock%' THEN 'in the pile; "came from" would be ' || s.clinic_name END
  FROM public.service_requests s WHERE s.voided IS NOT TRUE
$$;

-- Finds serials and links that cannot be trusted without a person looking. p_apply=false (default)
-- only REPORTS. With p_apply=true it records them in migration_quarantine; it never changes the data.
CREATE OR REPLACE FUNCTION public.legacy_scan(p_batch text, p_apply boolean DEFAULT false)
RETURNS TABLE(reason text, legacy_id text, app_sn text, detail text)
LANGUAGE plpgsql AS $$
#variable_conflict use_column
BEGIN
  CREATE TEMP TABLE _scan(reason text, legacy_id text, app_sn text, detail text) ON COMMIT DROP;
  -- malformed serials: anything that is not one of the known product prefixes + digits
  INSERT INTO _scan SELECT 'MALFORMED_SERIAL', a.app_sn, a.app_sn, 'does not match a known serial format'
    FROM (SELECT DISTINCT public._sn(app_sn) AS app_sn FROM public.service_requests WHERE voided IS NOT TRUE AND public._sn(app_sn) IS NOT NULL) a
   WHERE a.app_sn !~ '^(OP155S?|OW100S?|OE035S?|OE050S?)[0-9]{3,7}$';
  -- near-duplicates: different text, same unit once leading zeros are ignored (OP1553944 vs OP155003944)
  INSERT INTO _scan
    SELECT 'NEAR_DUPLICATE_SERIAL', d.app_sn, d.app_sn, 'same unit as ' || string_agg(DISTINCT o.app_sn, ', ')
      FROM (SELECT DISTINCT public._sn(app_sn) AS app_sn,
                   regexp_replace(public._sn(app_sn), '^(OP155S?|OW100S?|OE035S?|OE050S?)0*([0-9]+)$', '\1\2') AS k
              FROM public.service_requests WHERE voided IS NOT TRUE AND public._sn(app_sn) ~ '^(OP155S?|OW100S?|OE035S?|OE050S?)[0-9]+$') d
      JOIN (SELECT DISTINCT public._sn(app_sn) AS app_sn,
                   regexp_replace(public._sn(app_sn), '^(OP155S?|OW100S?|OE035S?|OE050S?)0*([0-9]+)$', '\1\2') AS k
              FROM public.service_requests WHERE voided IS NOT TRUE AND public._sn(app_sn) ~ '^(OP155S?|OW100S?|OE035S?|OE050S?)[0-9]+$') o
        ON o.k = d.k AND o.app_sn <> d.app_sn
     GROUP BY d.app_sn;
  -- self-links: a job that replaces itself, or a unit sent out as its own replacement
  INSERT INTO _scan SELECT 'SELF_LINK', s.request_id, s.app_sn, 'outgoing_service_job_id points at itself'
    FROM public.service_requests s WHERE s.voided IS NOT TRUE AND s.outgoing_service_job_id = s.request_id;
  -- NOTE: replacement_sn = app_sn is NOT a fault. On "REPLACEMENT FOR APP NOT HERE" the serial field holds the
  -- replacement that was sent (the clinic's own unit never came in), so those rows are valid by design.
  -- ambiguous: one job claimed as "the unit used for" by records of different clinics
  INSERT INTO _scan
    SELECT 'AMBIGUOUS_LINK', x.outgoing_service_job_id, NULL, 'claimed by ' || string_agg(x.request_id || ' (' || coalesce(x.clinic_name,'?') || ')', ', ')
      FROM public.service_requests x WHERE x.voided IS NOT TRUE AND coalesce(x.outgoing_service_job_id,'') <> ''
     GROUP BY x.outgoing_service_job_id HAVING count(DISTINCT lower(btrim(x.clinic_name))) > 1;
  -- conflicting state: a unit in the stock pile that is also an open job's own unit
  INSERT INTO _scan SELECT 'CONFLICTING_STATE', j.request_id, j.app_sn, 'in the TRT Stock pile and also an open job (' || j.status || ')'
    FROM public.service_requests j
    JOIN public.current_stock_state cs ON public._sn(cs.app_sn) = public._sn(j.app_sn)
   WHERE j.voided IS NOT TRUE AND j.status IN ('checked_in','in_progress','pending_final_qc','pending_shipping','needs_sorting');

  IF p_apply THEN
    INSERT INTO public.migration_quarantine(legacy_table, legacy_id, app_sn, reason, detail, batch)
    SELECT 'service_requests', sc.legacy_id, sc.app_sn, sc.reason, sc.detail, p_batch FROM _scan sc
    ON CONFLICT (legacy_table, legacy_id, reason) DO NOTHING;
  END IF;
  RETURN QUERY SELECT * FROM _scan ORDER BY 1, 2;
END $$;

-- Maps each CLEAN serial to its canonical identity. A quarantined serial is NOT mapped: it waits for a person.
CREATE OR REPLACE FUNCTION public.legacy_map_build(p_batch text, p_apply boolean DEFAULT false)
RETURNS TABLE(mapped integer, quarantined integer)
LANGUAGE plpgsql AS $$
#variable_conflict use_column
DECLARE v_map integer; v_q integer;
BEGIN
  CREATE TEMP TABLE _sns ON COMMIT DROP AS
    SELECT DISTINCT public._sn(app_sn) AS app_sn FROM public.service_requests WHERE voided IS NOT TRUE AND public._sn(app_sn) IS NOT NULL;
  CREATE TEMP TABLE _bad ON COMMIT DROP AS
    SELECT DISTINCT sc.app_sn FROM public.legacy_scan(p_batch, false) sc WHERE sc.app_sn IS NOT NULL
       AND sc.reason IN ('MALFORMED_SERIAL','NEAR_DUPLICATE_SERIAL');
  SELECT count(*)::int INTO v_q FROM _bad;
  SELECT count(*)::int INTO v_map FROM _sns WHERE app_sn NOT IN (SELECT app_sn FROM _bad);
  IF p_apply THEN
    INSERT INTO public.legacy_map(legacy_table, legacy_id, canonical_kind, canonical_id, evidence, confidence, batch)
    SELECT 'service_requests.app_sn', n.app_sn, 'serial', n.app_sn, 'well-formed and unique after ignoring leading zeros', 'HIGH', p_batch
      FROM _sns n WHERE n.app_sn NOT IN (SELECT app_sn FROM _bad)
    ON CONFLICT (legacy_table, legacy_id, canonical_kind) DO NOTHING;
  END IF;
  RETURN QUERY SELECT v_map, v_q;
END $$;

-- Creates AWAITING_REPLACEMENT obligations for jobs genuinely waiting for a unit, and nothing else.
-- Jobs waiting on MTS are NOT obligations. Quarantined jobs are skipped. Dry run unless p_apply.
CREATE OR REPLACE FUNCTION public.rep_backfill_obligations(p_batch text, p_apply boolean DEFAULT false, p_actor uuid DEFAULT NULL)
RETURNS TABLE(request_id text, clinic_name text, original_sn text, original_presence text, action text)
LANGUAGE plpgsql AS $$
#variable_conflict use_column
DECLARE r record; v_pres text; v_sn text; v_reason text;
BEGIN
  FOR r IN SELECT b.request_id, b.clinic_name, b.app_sn FROM public.rep_backfill_report() b WHERE b.classification = 'OPEN_REPLACEMENT_OBLIGATION' ORDER BY b.request_id LOOP
    v_sn := public._sn(r.app_sn);
    IF v_sn IS NULL THEN v_pres := 'NOT_EXPECTED'; v_reason := 'the clinic''s unit never came in (imported from ' || r.request_id || ')';
    ELSE v_pres := 'RECEIVED'; v_reason := NULL; END IF;
    request_id := r.request_id; clinic_name := r.clinic_name; original_sn := v_sn; original_presence := v_pres;
    IF EXISTS (SELECT 1 FROM public.migration_quarantine q WHERE q.legacy_id = r.request_id AND q.status = 'OPEN') THEN
      action := 'SKIPPED_QUARANTINED'; RETURN NEXT; CONTINUE;
    END IF;
    IF EXISTS (SELECT 1 FROM public.replacement_obligations o WHERE o.origin_request_id = r.request_id AND o.status <> 'CANCELLED') THEN
      action := 'ALREADY_EXISTS'; RETURN NEXT; CONTINUE;
    END IF;
    IF p_apply THEN
      INSERT INTO public.replacement_obligations(clinic_name, origin_request_id, original_sn, original_presence, reason_code, created_by, legacy_source)
      VALUES (btrim(r.clinic_name), r.request_id, v_sn, v_pres, v_reason, p_actor, p_batch);
      action := 'CREATED';
    ELSE action := 'WOULD_CREATE'; END IF;
    RETURN NEXT;
  END LOOP;
END $$;

-- Seeds the ledger and stock episodes with where TRT Stock units are TODAY. Marked legacy_source,
-- so imported facts are never mistaken for live movements. "Came from" is filled ONLY where the
-- unit's own stocked record names the clinic it was parked under (the specific relationship), and
-- says so; otherwise it stays empty ("origin not recorded"). Idempotent. Dry run unless p_apply.
CREATE OR REPLACE FUNCTION public.serial_backfill_from_stock(p_apply boolean DEFAULT false, p_actor uuid DEFAULT NULL)
RETURNS TABLE(app_sn text, came_from text, provenance text, action text)
LANGUAGE plpgsql AS $$
#variable_conflict use_column
DECLARE r record; v_ev uuid; v_from text; v_req text; v_sn text;
BEGIN
  FOR r IN SELECT cs.app_sn, cs.condition, cs.entered_at FROM public.current_stock_state cs WHERE cs.app_sn IS NOT NULL ORDER BY cs.app_sn LOOP
    v_sn := public._sn(r.app_sn); app_sn := v_sn;
    SELECT s.clinic_name, s.request_id INTO v_from, v_req FROM public.service_requests s
     WHERE s.voided IS NOT TRUE AND public._sn(s.app_sn) = v_sn AND s.status = 'stocked'
     ORDER BY s.request_id DESC LIMIT 1;
    IF v_from IS NOT NULL AND (lower(btrim(v_from)) LIKE '%trt%stock%' OR lower(btrim(v_from)) LIKE '%not here%'
                            OR lower(btrim(v_from)) LIKE '%tradeshow%') THEN v_from := NULL; END IF;
    came_from := v_from;
    provenance := CASE WHEN v_from IS NULL THEN 'origin not recorded' ELSE 'from the stocked record ' || v_req END;
    IF EXISTS (SELECT 1 FROM public.serial_events e WHERE e.app_sn = v_sn) THEN action := 'ALREADY_HAS_HISTORY'; RETURN NEXT; CONTINUE; END IF;
    IF p_apply THEN
      v_ev := public._append_event(v_sn, 'BACKFILL_STATE', p_actor, p_to => 'TRT_STOCK', p_assignment => 'TRT_STOCK',
                p_readiness => CASE r.condition WHEN 'ready' THEN 'READY' WHEN 'needs_work' THEN 'NEEDS_WORK'
                                                WHEN 'hold' THEN 'HOLD' WHEN 'quarantine' THEN 'HOLD' ELSE 'UNKNOWN' END,
                p_reason => 'backfill from current_stock_state', p_legacy => 'current_stock_state', p_occurred => r.entered_at,
                p_source_clinic => v_from, p_request_id => v_req);
      PERFORM public._stock_open(v_sn, v_ev, v_from, v_req, NULL, r.entered_at, provenance);
      action := 'IMPORTED';
    ELSE action := 'WOULD_IMPORT'; END IF;
    RETURN NEXT;
  END LOOP;
END $$;


-- ═══ 21. OBSERVE: record what the live screens did, without arguing ═════════════════════════
-- While the existing screens are still the authority, they cannot be stopped by the ledger's stricter rules (it
-- would refuse a unit that ships without a recorded test, for instance). These record the FACT, tolerate
-- repeats, and never refuse for business reasons. They still require a named, permitted person and an
-- idempotency key. Once the screens use the strict commands above, nothing calls these.

-- A unit changed place. Repeating the same place is a harmless no-op. IN_TRANSIT is allowed here (a plain shipment).
CREATE OR REPLACE FUNCTION public.serial_observe(
  p_key text, p_sn text, p_to text, p_reason text, p_actor uuid,
  p_source_clinic text DEFAULT NULL, p_assigned_clinic text DEFAULT NULL, p_request_id text DEFAULT NULL,
  p_readiness text DEFAULT NULL, p_occurred timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_sn text := public._sn(p_sn); v_hash text; v_replay jsonb; st public.serial_current_state; v_ev uuid; v_x uuid; v_res jsonb;
BEGIN
  PERFORM public._require(p_actor, 'work');
  v_hash := md5(concat_ws('|', v_sn, p_to, p_reason, p_source_clinic, p_assigned_clinic, p_request_id, p_readiness));
  v_replay := public._receipt_replay(p_key, 'serial_observe', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_sn IS NULL THEN PERFORM public._rp_fail('RP422', 'a serial is required'); END IF;
  IF p_to NOT IN ('CLINIC','RECEIVING','BENCH','TRT_STOCK','MTS','QC_BENCH','SHIPPING','IN_TRANSIT','SCRAP','UNKNOWN') THEN
    PERFORM public._rp_fail('RP422', 'unknown place ' || COALESCE(p_to, 'nothing')); END IF;
  PERFORM public._serial_lock(v_sn);
  SELECT * INTO st FROM public.serial_current_state WHERE app_sn = v_sn;
  IF COALESCE(st.location, 'UNKNOWN') = p_to AND st.app_sn IS NOT NULL THEN
    IF p_readiness IS NOT NULL AND p_readiness IS DISTINCT FROM st.readiness THEN
      PERFORM public._append_event(v_sn, 'READINESS_SET', p_actor, p_readiness => p_readiness, p_request_id => p_request_id, p_reason => COALESCE(p_reason, 'OBSERVED'), p_command => p_key);
    END IF;
    v_res := jsonb_build_object('ok', true, 'noop', true, 'serial', v_sn, 'at', p_to);
    RETURN public._receipt_save(p_key, 'serial_observe', v_hash, v_res, p_actor);
  END IF;
  IF COALESCE(st.location, '') = 'TRT_STOCK' THEN
    v_x := public._append_event(v_sn, 'STOCK_EXITED', p_actor, p_request_id => p_request_id, p_reason => COALESCE(p_reason, 'OBSERVED'), p_command => p_key);
    PERFORM public._stock_close(v_sn, v_x);
  END IF;
  v_ev := public._append_event(v_sn, 'MOVED', p_actor, p_to => p_to,
            p_assignment => CASE WHEN p_to = 'TRT_STOCK' THEN 'TRT_STOCK' WHEN p_assigned_clinic IS NOT NULL THEN 'CLINIC' END,
            p_clinic => CASE WHEN p_to = 'TRT_STOCK' THEN NULL ELSE p_assigned_clinic END,
            p_readiness => p_readiness, p_source_clinic => p_source_clinic, p_request_id => p_request_id,
            p_reason => COALESCE(p_reason, 'OBSERVED'), p_command => p_key, p_legacy => 'live_screen', p_occurred => p_occurred);
  IF p_to = 'TRT_STOCK' THEN
    v_x := public._append_event(v_sn, 'STOCK_ENTERED', p_actor, p_source_clinic => p_source_clinic, p_request_id => p_request_id,
                                p_reason => COALESCE(p_reason, 'OBSERVED'), p_command => p_key, p_legacy => 'live_screen');
    PERFORM public._stock_open(v_sn, v_x, p_source_clinic, p_request_id, NULL);
  END IF;
  v_res := jsonb_build_object('ok', true, 'noop', false, 'event_id', v_ev, 'serial', v_sn, 'from', COALESCE(st.location, 'UNKNOWN'), 'to', p_to);
  RETURN public._receipt_save(p_key, 'serial_observe', v_hash, v_res, p_actor);
END $$;

-- The live screens gave a waiting case a replacement unit. Records the reservation; does not judge eligibility.
CREATE OR REPLACE FUNCTION public.rep_observe_assignment(
  p_key text, p_origin_request_id text, p_outgoing_sn text, p_actor uuid, p_stock_request_id text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_out text := public._sn(p_outgoing_sn); v_hash text; v_replay jsonb; o public.replacement_obligations; a public.replacement_assignments;
        st public.serial_current_state; v_status text; v_res jsonb;
BEGIN
  PERFORM public._require(p_actor, 'work');
  v_hash := md5(concat_ws('|', p_origin_request_id, v_out, p_stock_request_id));
  v_replay := public._receipt_replay(p_key, 'rep_observe_assignment', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO o FROM public.replacement_obligations WHERE origin_request_id = p_origin_request_id AND status <> 'CANCELLED' FOR UPDATE;
  IF NOT FOUND THEN PERFORM public._rp_fail('RP404', 'no replacement case is recorded for ' || COALESCE(p_origin_request_id, 'that job')); END IF;
  IF v_out IS NULL THEN PERFORM public._rp_fail('RP422', 'a serial is required'); END IF;
  IF o.status = 'FULFILLED' THEN
    v_res := jsonb_build_object('ok', true, 'noop', true, 'obligation_id', o.id, 'status', o.status);
    RETURN public._receipt_save(p_key, 'rep_observe_assignment', v_hash, v_res, p_actor);
  END IF;
  PERFORM public._serial_lock(v_out);
  SELECT * INTO a FROM public.replacement_assignments WHERE obligation_id = o.id AND released_at IS NULL AND completed_at IS NULL FOR UPDATE;
  IF FOUND AND a.outgoing_sn = v_out THEN
    v_res := jsonb_build_object('ok', true, 'noop', true, 'obligation_id', o.id, 'status', o.status);
    RETURN public._receipt_save(p_key, 'rep_observe_assignment', v_hash, v_res, p_actor);
  END IF;
  IF FOUND THEN
    UPDATE public.replacement_assignments SET released_at = now(), released_by = p_actor, release_reason = 'live screen chose another unit' WHERE id = a.id;
    PERFORM public._append_event(a.outgoing_sn, 'RESERVATION_RELEASED', p_actor, p_obligation => o.id, p_reason => 'live screen chose another unit', p_command => p_key);
  END IF;
  -- the live screen is the authority: if this unit was reserved for another case, that reservation ends
  FOR a IN SELECT * FROM public.replacement_assignments WHERE outgoing_sn = v_out AND released_at IS NULL AND completed_at IS NULL FOR UPDATE LOOP
    UPDATE public.replacement_assignments SET released_at = now(), released_by = p_actor, release_reason = 'live screen reused this unit' WHERE id = a.id;
    PERFORM public._append_event(v_out, 'RESERVATION_RELEASED', p_actor, p_obligation => a.obligation_id, p_reason => 'live screen reused this unit', p_command => p_key);
    UPDATE public.replacement_obligations SET status = 'AWAITING_REPLACEMENT', version = version + 1 WHERE id = a.obligation_id AND status NOT IN ('FULFILLED','CANCELLED');
  END LOOP;
  INSERT INTO public.replacement_assignments(obligation_id, outgoing_sn, assigned_by, stock_request_id) VALUES (o.id, v_out, p_actor, p_stock_request_id);
  PERFORM public._append_event(v_out, 'RESERVED', p_actor, p_obligation => o.id, p_request_id => p_stock_request_id, p_reason => 'REPLACEMENT_RESERVED', p_command => p_key, p_legacy => 'live_screen');
  SELECT * INTO st FROM public.serial_current_state WHERE app_sn = v_out;
  v_status := CASE WHEN COALESCE(st.readiness, 'UNKNOWN') = 'READY' THEN 'READY_TO_SHIP' ELSE 'RESERVED' END;
  UPDATE public.replacement_obligations SET status = v_status, version = version + 1 WHERE id = o.id RETURNING * INTO o;
  v_res := jsonb_build_object('ok', true, 'noop', false, 'obligation_id', o.id, 'status', o.status, 'outgoing', v_out);
  RETURN public._receipt_save(p_key, 'rep_observe_assignment', v_hash, v_res, p_actor);
END $$;

-- A unit physically left (tracking entered, or the shipment scanned). One shipment, one item, one DISPATCHED event.
-- If it was a replacement for a recorded case, that case is fulfilled (once). Never creates a charge or an amount.
CREATE OR REPLACE FUNCTION public.ship_observe_out(
  p_key text, p_sn text, p_clinic text, p_tracking text, p_actor uuid, p_request_id text DEFAULT NULL, p_origin_request_id text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_sn text := public._sn(p_sn); v_hash text; v_replay jsonb; s public.shipments; o public.replacement_obligations; a public.replacement_assignments;
        st public.serial_current_state; v_ev uuid; v_x uuid; v_item uuid; v_trk text := NULLIF(btrim(p_tracking), ''); v_res jsonb;
BEGIN
  PERFORM public._require(p_actor, 'work');
  v_hash := md5(concat_ws('|', v_sn, p_clinic, v_trk, p_request_id, p_origin_request_id));
  v_replay := public._receipt_replay(p_key, 'ship_observe_out', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_sn IS NULL THEN PERFORM public._rp_fail('RP422', 'a serial is required'); END IF;
  IF p_clinic IS NULL OR btrim(p_clinic) = '' THEN PERFORM public._rp_fail('RP422', 'a destination clinic is required'); END IF;
  PERFORM public._serial_lock(v_sn);
  SELECT * INTO st FROM public.serial_current_state WHERE app_sn = v_sn;
  IF COALESCE(st.location, '') = 'IN_TRANSIT' THEN
    v_res := jsonb_build_object('ok', true, 'noop', true, 'serial', v_sn);
    RETURN public._receipt_save(p_key, 'ship_observe_out', v_hash, v_res, p_actor);
  END IF;
  IF p_origin_request_id IS NOT NULL THEN
    SELECT * INTO o FROM public.replacement_obligations WHERE origin_request_id = p_origin_request_id AND status <> 'CANCELLED' FOR UPDATE;
  END IF;
  IF COALESCE(st.location, '') = 'TRT_STOCK' THEN
    v_x := public._append_event(v_sn, 'STOCK_EXITED', p_actor, p_obligation => o.id, p_request_id => p_request_id, p_reason => 'DISPATCHED', p_command => p_key);
    PERFORM public._stock_close(v_sn, v_x);
  END IF;
  INSERT INTO public.shipments(method, tracking_number, status, created_by, dispatched_at)
  VALUES (CASE WHEN v_trk IS NULL THEN 'NO_TRACKING' ELSE 'CARRIER' END, v_trk, 'DISPATCHED', p_actor, now()) RETURNING * INTO s;
  v_ev := public._append_event(v_sn, 'DISPATCHED', p_actor, p_to => 'IN_TRANSIT', p_assignment => 'CLINIC', p_clinic => p_clinic,
            p_obligation => o.id, p_request_id => p_request_id, p_reason => 'DISPATCHED', p_command => p_key, p_legacy => 'live_screen');
  IF o.id IS NOT NULL THEN
    SELECT * INTO a FROM public.replacement_assignments WHERE obligation_id = o.id AND released_at IS NULL AND completed_at IS NULL FOR UPDATE;
    IF FOUND AND a.outgoing_sn <> v_sn THEN
      UPDATE public.replacement_assignments SET released_at = now(), released_by = p_actor, release_reason = 'live screen shipped another unit' WHERE id = a.id;
      a := NULL;
    END IF;
    IF a.id IS NULL THEN
      INSERT INTO public.replacement_assignments(obligation_id, outgoing_sn, assigned_by, completed_at) VALUES (o.id, v_sn, p_actor, now()) RETURNING * INTO a;
    ELSE
      UPDATE public.replacement_assignments SET completed_at = now() WHERE id = a.id;
    END IF;
  END IF;
  INSERT INTO public.shipment_items(shipment_id, app_sn, obligation_id, assignment_id, destination_clinic, dispatch_event_id, dispatched_at)
  VALUES (s.id, v_sn, o.id, a.id, p_clinic, v_ev, now()) RETURNING id INTO v_item;
  IF o.id IS NOT NULL AND o.status <> 'FULFILLED' THEN
    UPDATE public.replacement_obligations SET status = 'FULFILLED', fulfilled_at = now(), version = version + 1 WHERE id = o.id;
    INSERT INTO public.accounting_activity(source_event_id, obligation_id, app_sn, category, activity_kind, created_by)
    VALUES (v_ev, o.id, v_sn, 'REPLACEMENT', 'FULFILLMENT', p_actor) ON CONFLICT DO NOTHING;
  END IF;
  v_res := jsonb_build_object('ok', true, 'noop', false, 'serial', v_sn, 'item_id', v_item, 'obligation_id', o.id);
  RETURN public._receipt_save(p_key, 'ship_observe_out', v_hash, v_res, p_actor);
END $$;
