-- 2026-10-03. Serial ledger + replacement obligations.
--
-- WHY. Today one text column (service_requests.clinic_name) is asked to mean four different
-- things: where a unit is, who it is assigned to, where it came from, and who it is for. So a
-- unit in the TRT Stock pile can carry a clinic's name, a stock unit used for a replacement is
-- renamed to the clinic, and "Waiting for Replacement" is two lists with one title. This adds the
-- missing separation as NEW tables. It changes NOTHING that exists.
--
--   serial_events            append-only ledger: every real movement / assignment of a serial
--   serial_current_state     VIEW: where a serial is now, derived from the ledger (never edited)
--   stock_episodes           VIEW: each stay in TRT Stock, with where it came from
--   replacement_obligations  what SoftWave owes a clinic, independent of any serial's location
--   replacement_assignments  which stock unit is reserved for an obligation (history kept)
--   command_receipts         idempotency: a retried command returns its first answer
--
-- SAFE FOR THE OLD APP. Production code does not know these objects, so it cannot be affected.
-- No trigger is added to any existing table, no foreign key points into an existing table
-- (references to service_requests / applicators are plain text, so a delete there can never
-- be blocked), and no existing row is read or changed. Nothing here runs by itself.
--
-- HOW IT IS USED. Only through the rep_* / serial_* functions below. They validate, lock, append
-- and update in ONE transaction, and answer with a jsonb result. Errors carry a stable SQLSTATE:
--   RP404 not found     RP409 conflict (stale version, already reserved, race lost)
--   RP422 not allowed (a rule was broken; the message says which)
--
-- Roll back with 20260701000083_..._ROLLBACK.sql (drops only these objects).

-- ── 1. The ledger ──────────────────────────────────────────────────────────────────────────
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
  from_location  text CHECK (from_location IS NULL OR from_location IN
                   ('CLINIC','RECEIVING','BENCH','TRT_STOCK','MTS','QC_BENCH','SHIPPING','IN_TRANSIT','SCRAP','UNKNOWN')),
  to_location    text CHECK (to_location IS NULL OR to_location IN
                   ('CLINIC','RECEIVING','BENCH','TRT_STOCK','MTS','QC_BENCH','SHIPPING','IN_TRANSIT','SCRAP','UNKNOWN')),
  assignment_type text CHECK (assignment_type IS NULL OR assignment_type IN ('TRT_STOCK','CLINIC','UNASSIGNED')),
  assigned_clinic text,
  readiness      text CHECK (readiness IS NULL OR readiness IN
                   ('UNKNOWN','NEEDS_WORK','QC_REQUIRED','READY','HOLD','RETIRED')),
  source_clinic  text,                 -- provenance: where THIS movement/stock stay came from
  request_id     text,                 -- the service record involved (plain text, no FK)
  obligation_id  uuid,
  reason_code    text,
  notes          text,
  command_id     text,                 -- idempotency key of the command that wrote it
  legacy_source  text,                 -- set by backfills so imported facts are never mistaken for live ones
  correction_of  uuid REFERENCES public.serial_events(id),
  UNIQUE (app_sn, serial_seq)
);
CREATE UNIQUE INDEX IF NOT EXISTS serial_events_command_once
  ON public.serial_events (command_id, event_type, app_sn) WHERE command_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS serial_events_by_serial ON public.serial_events (app_sn, serial_seq DESC);
CREATE INDEX IF NOT EXISTS serial_events_by_correction ON public.serial_events (correction_of) WHERE correction_of IS NOT NULL;

-- Append-only. A mistake is fixed by a CORRECTION event that points at it; the original stays.
CREATE OR REPLACE FUNCTION public.serial_events_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'serial_events is append-only: add a CORRECTION event instead of editing or deleting'
    USING ERRCODE = 'RP422';
END $$;
DROP TRIGGER IF EXISTS trg_serial_events_immutable ON public.serial_events;
CREATE TRIGGER trg_serial_events_immutable BEFORE UPDATE OR DELETE ON public.serial_events
  FOR EACH ROW EXECUTE FUNCTION public.serial_events_immutable();

-- ── 2. Obligations and assignments ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.replacement_obligations (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_name         text NOT NULL,            -- snapshot of the name; clinic ids are not trustworthy yet
  clinic_swid         integer,
  origin_request_id   text,                     -- the service record that created the need (plain text)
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
  version             integer NOT NULL DEFAULT 1,
  -- an unknown original is allowed only with a stated reason, never silently
  CONSTRAINT original_or_reason CHECK (original_sn IS NOT NULL OR reason_code IS NOT NULL),
  CONSTRAINT received_needs_serial CHECK (original_presence <> 'RECEIVED' OR original_sn IS NOT NULL)
);
-- One OPEN obligation per business case, however many times a client retries.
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
-- The two guarantees that make double-assignment impossible, whatever the application does:
CREATE UNIQUE INDEX IF NOT EXISTS replacement_assignment_one_per_obligation
  ON public.replacement_assignments (obligation_id) WHERE released_at IS NULL AND completed_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS replacement_assignment_one_per_serial
  ON public.replacement_assignments (outgoing_sn) WHERE released_at IS NULL AND completed_at IS NULL;

CREATE TABLE IF NOT EXISTS public.command_receipts (
  key          text PRIMARY KEY,
  command      text NOT NULL,
  request_hash text NOT NULL,
  response     jsonb NOT NULL,
  actor        uuid,
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- ── 3. Derived read models (views: they cannot drift from the ledger) ──────────────────────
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

CREATE OR REPLACE VIEW public.stock_episodes WITH (security_invoker = true) AS
SELECT en.id AS entered_event_id, en.app_sn, en.occurred_at AS entered_at,
       en.source_clinic AS came_from, en.request_id AS source_request_id, en.obligation_id AS source_obligation_id,
       ex.id AS exited_event_id, ex.occurred_at AS exited_at
FROM public.serial_events en
LEFT JOIN LATERAL (
  SELECT x.id, x.occurred_at FROM public.serial_events x
   WHERE x.app_sn = en.app_sn AND x.event_type = 'STOCK_EXITED' AND x.serial_seq > en.serial_seq
     AND NOT EXISTS (SELECT 1 FROM public.serial_events c WHERE c.correction_of = x.id)
   ORDER BY x.serial_seq LIMIT 1) ex ON true
WHERE en.event_type = 'STOCK_ENTERED'
  AND NOT EXISTS (SELECT 1 FROM public.serial_events c WHERE c.correction_of = en.id);

-- ── 4. Row-level security, same convention as every other table ────────────────────────────
ALTER TABLE public.serial_events           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.replacement_obligations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.replacement_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.command_receipts        ENABLE ROW LEVEL SECURITY;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='serial_events' AND policyname='authenticated_softwavetrt') THEN
    CREATE POLICY "authenticated_softwavetrt" ON public.serial_events FOR ALL USING (is_softwavetrt_user());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='replacement_obligations' AND policyname='authenticated_softwavetrt') THEN
    CREATE POLICY "authenticated_softwavetrt" ON public.replacement_obligations FOR ALL USING (is_softwavetrt_user());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='replacement_assignments' AND policyname='authenticated_softwavetrt') THEN
    CREATE POLICY "authenticated_softwavetrt" ON public.replacement_assignments FOR ALL USING (is_softwavetrt_user());
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='command_receipts' AND policyname='authenticated_softwavetrt') THEN
    CREATE POLICY "authenticated_softwavetrt" ON public.command_receipts FOR ALL USING (is_softwavetrt_user());
  END IF;
END $$;

-- ── 5. Internal helpers ────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._sn(p text) RETURNS text LANGUAGE sql IMMUTABLE AS
  $$ SELECT NULLIF(upper(btrim(p)), '') $$;

CREATE OR REPLACE FUNCTION public._rp_fail(p_code text, p_msg text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION '%', p_msg USING ERRCODE = p_code; END $$;

-- Same key + same request -> the first answer again. Same key + different request -> conflict.
CREATE OR REPLACE FUNCTION public._receipt_replay(p_key text, p_command text, p_hash text) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE r public.command_receipts;
BEGIN
  IF p_key IS NULL OR btrim(p_key) = '' THEN PERFORM public._rp_fail('RP422', 'an idempotency key is required'); END IF;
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

-- One lock per serial so two commands on the same unit take turns. Always take serial locks in
-- sorted order if a command ever needs two.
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

-- ── 6. Commands ────────────────────────────────────────────────────────────────────────────

-- Record that a serial physically moved. Validated against where the ledger says it is.
CREATE OR REPLACE FUNCTION public.serial_move(
  p_key text, p_sn text, p_to text, p_reason text DEFAULT NULL, p_expected_version integer DEFAULT NULL,
  p_actor uuid DEFAULT NULL, p_notes text DEFAULT NULL, p_occurred timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; st public.serial_current_state; v_ev uuid; v_sn text := public._sn(p_sn);
BEGIN
  v_hash := md5(concat_ws('|', v_sn, p_to, p_reason, p_expected_version, p_occurred));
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
  IF COALESCE(st.location, 'UNKNOWN') = p_to THEN
    PERFORM public._rp_fail('RP422', v_sn || ' is already recorded at ' || p_to);
  END IF;
  v_ev := public._append_event(v_sn, 'MOVED', p_actor, p_to => p_to, p_reason => p_reason, p_notes => p_notes,
                               p_command => p_key, p_occurred => p_occurred);
  RETURN public._receipt_save(p_key, 'serial_move', v_hash,
    jsonb_build_object('ok', true, 'event_id', v_ev, 'serial', v_sn, 'from', COALESCE(st.location, 'UNKNOWN'), 'to', p_to), p_actor);
END $$;

-- Start tracking what is owed to a clinic. One open obligation per business case.
CREATE OR REPLACE FUNCTION public.rep_create_obligation(
  p_key text, p_clinic_name text, p_origin_request_id text, p_original_sn text DEFAULT NULL,
  p_original_presence text DEFAULT 'UNKNOWN', p_reason text DEFAULT NULL, p_clinic_swid integer DEFAULT NULL,
  p_priority text DEFAULT NULL, p_kind text DEFAULT 'UNKNOWN', p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; o public.replacement_obligations; v_sn text := public._sn(p_original_sn); v_res jsonb;
BEGIN
  v_hash := md5(concat_ws('|', p_clinic_name, p_origin_request_id, v_sn, p_original_presence, p_reason, p_clinic_swid, p_kind));
  v_replay := public._receipt_replay(p_key, 'rep_create_obligation', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_clinic_name IS NULL OR btrim(p_clinic_name) = '' THEN PERFORM public._rp_fail('RP422', 'a clinic is required'); END IF;
  IF v_sn IS NULL AND (p_reason IS NULL OR btrim(p_reason) = '') THEN
    PERFORM public._rp_fail('RP422', 'with no original serial, say why (the unit never came in, is expected later, ...)');
  END IF;
  IF p_original_presence = 'RECEIVED' AND v_sn IS NULL THEN
    PERFORM public._rp_fail('RP422', 'a received original needs its serial');
  END IF;
  -- The same business case again (a different key, a double click): return the one that exists.
  IF p_origin_request_id IS NOT NULL THEN
    SELECT * INTO o FROM public.replacement_obligations
     WHERE origin_request_id = p_origin_request_id AND status <> 'CANCELLED';
    IF FOUND THEN
      v_res := jsonb_build_object('ok', true, 'existing', true, 'obligation_id', o.id, 'status', o.status, 'version', o.version);
      RETURN public._receipt_save(p_key, 'rep_create_obligation', v_hash, v_res, p_actor);
    END IF;
  END IF;
  INSERT INTO public.replacement_obligations(clinic_name, clinic_swid, origin_request_id, original_sn, original_presence,
         replacement_kind, priority, reason_code, created_by)
  VALUES (btrim(p_clinic_name), p_clinic_swid, p_origin_request_id, v_sn, p_original_presence,
          COALESCE(p_kind, 'UNKNOWN'), p_priority, p_reason, p_actor)
  RETURNING * INTO o;
  v_res := jsonb_build_object('ok', true, 'existing', false, 'obligation_id', o.id, 'status', o.status, 'version', o.version);
  RETURN public._receipt_save(p_key, 'rep_create_obligation', v_hash, v_res, p_actor);
END $$;

-- The original has now physically arrived (it may be after the obligation was created, or even
-- after it was fulfilled: it is recorded against the SAME case, never as a new replacement).
CREATE OR REPLACE FUNCTION public.rep_receive_original(
  p_key text, p_obligation_id uuid, p_sn text, p_actor uuid DEFAULT NULL, p_occurred timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; o public.replacement_obligations; v_sn text := public._sn(p_sn); v_ev uuid; v_res jsonb;
BEGIN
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
  UPDATE public.replacement_obligations
     SET original_sn = v_sn, original_presence = 'RECEIVED', version = version + 1 WHERE id = o.id RETURNING * INTO o;
  v_res := jsonb_build_object('ok', true, 'event_id', v_ev, 'obligation_id', o.id, 'status', o.status, 'version', o.version);
  RETURN public._receipt_save(p_key, 'rep_receive_original', v_hash, v_res, p_actor);
END $$;

-- The customer's returned unit goes into TRT Stock. The obligation STAYS OPEN: no replacement is
-- needed to do this, and doing it does not fulfil anything.
CREATE OR REPLACE FUNCTION public.rep_return_original_to_stock(
  p_key text, p_obligation_id uuid, p_expected_version integer DEFAULT NULL, p_confirm_present boolean DEFAULT false,
  p_readiness text DEFAULT 'NEEDS_WORK', p_source_request_id text DEFAULT NULL, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; o public.replacement_obligations; st public.serial_current_state; v_open int; v_m uuid; v_s uuid; v_res jsonb;
BEGIN
  v_hash := md5(concat_ws('|', p_obligation_id, p_expected_version, p_confirm_present, p_readiness, p_source_request_id));
  v_replay := public._receipt_replay(p_key, 'rep_return_original_to_stock', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_readiness NOT IN ('UNKNOWN','NEEDS_WORK','QC_REQUIRED','READY','HOLD') THEN
    PERFORM public._rp_fail('RP422', 'readiness must be one of UNKNOWN, NEEDS_WORK, QC_REQUIRED, READY, HOLD');
  END IF;
  SELECT * INTO o FROM public.replacement_obligations WHERE id = p_obligation_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public._rp_fail('RP404', 'no such replacement obligation'); END IF;
  IF p_expected_version IS NOT NULL AND o.version <> p_expected_version THEN
    PERFORM public._rp_fail('RP409', 'this case changed since you loaded it');
  END IF;
  IF o.original_sn IS NULL THEN PERFORM public._rp_fail('RP422', 'there is no original serial to put into stock'); END IF;
  IF o.original_presence <> 'RECEIVED' THEN
    PERFORM public._rp_fail('RP422', 'the original has not been received: it cannot go into stock yet');
  END IF;
  PERFORM public._serial_lock(o.original_sn);
  SELECT * INTO st FROM public.serial_current_state WHERE app_sn = o.original_sn;
  -- Already in stock from this case: a retry under a new key must not open a second stay.
  SELECT count(*) INTO v_open FROM public.stock_episodes WHERE app_sn = o.original_sn AND exited_at IS NULL;
  IF v_open > 0 AND COALESCE(st.location, '') = 'TRT_STOCK' THEN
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
  UPDATE public.replacement_obligations
     SET original_disposition = 'TRT_STOCK', disposition_event_id = v_m, version = version + 1
   WHERE id = o.id RETURNING * INTO o;
  v_res := jsonb_build_object('ok', true, 'noop', false, 'obligation_id', o.id, 'status', o.status, 'version', o.version,
                              'serial', o.original_sn, 'stock_event_id', v_s);
  RETURN public._receipt_save(p_key, 'rep_return_original_to_stock', v_hash, v_res, p_actor);
END $$;

-- Reserve a stock unit for the obligation. Does not move it, does not create service, QC or billing.
CREATE OR REPLACE FUNCTION public.rep_assign(
  p_key text, p_obligation_id uuid, p_outgoing_sn text, p_expected_version integer DEFAULT NULL,
  p_swap boolean DEFAULT false, p_stock_request_id text DEFAULT NULL, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; o public.replacement_obligations; st public.serial_current_state; v_out text := public._sn(p_outgoing_sn);
        a public.replacement_assignments; v_status text; v_ev uuid; v_res jsonb;
BEGIN
  v_hash := md5(concat_ws('|', p_obligation_id, v_out, p_expected_version, p_swap, p_stock_request_id));
  v_replay := public._receipt_replay(p_key, 'rep_assign', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF v_out IS NULL THEN PERFORM public._rp_fail('RP422', 'choose the unit to send'); END IF;
  SELECT * INTO o FROM public.replacement_obligations WHERE id = p_obligation_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public._rp_fail('RP404', 'no such replacement obligation'); END IF;
  IF p_expected_version IS NOT NULL AND o.version <> p_expected_version THEN
    PERFORM public._rp_fail('RP409', 'this case changed since you loaded it');
  END IF;
  IF o.status IN ('FULFILLED','CANCELLED') THEN PERFORM public._rp_fail('RP422', 'this case is already ' || lower(o.status)); END IF;
  IF o.original_sn IS NOT NULL AND o.original_sn = v_out THEN
    PERFORM public._rp_fail('RP422', 'a unit cannot be its own replacement');
  END IF;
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
    INSERT INTO public.replacement_assignments(obligation_id, outgoing_sn, assigned_by, stock_request_id)
    VALUES (o.id, v_out, p_actor, p_stock_request_id);
  EXCEPTION WHEN unique_violation THEN
    PERFORM public._rp_fail('RP409', v_out || ' is already reserved for another case');
  END;
  v_status := CASE st.readiness WHEN 'READY' THEN 'READY_TO_SHIP' WHEN 'QC_REQUIRED' THEN 'QC_PENDING' ELSE 'RESERVED' END;
  v_ev := public._append_event(v_out, 'RESERVED', p_actor, p_obligation => o.id, p_request_id => p_stock_request_id,
                               p_reason => 'REPLACEMENT_RESERVED', p_command => p_key);
  UPDATE public.replacement_obligations SET status = v_status, version = version + 1 WHERE id = o.id RETURNING * INTO o;
  v_res := jsonb_build_object('ok', true, 'noop', false, 'obligation_id', o.id, 'status', o.status, 'version', o.version, 'outgoing', v_out, 'event_id', v_ev);
  RETURN public._receipt_save(p_key, 'rep_assign', v_hash, v_res, p_actor);
END $$;

CREATE OR REPLACE FUNCTION public.rep_release(
  p_key text, p_obligation_id uuid, p_reason text, p_expected_version integer DEFAULT NULL, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; o public.replacement_obligations; a public.replacement_assignments; v_res jsonb;
BEGIN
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

-- QC applies to the unit that is actually going out, and only to that unit.
CREATE OR REPLACE FUNCTION public.rep_record_qc(
  p_key text, p_obligation_id uuid, p_serial text, p_result text, p_electrical_ok boolean DEFAULT NULL,
  p_exemption_reason text DEFAULT NULL, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; o public.replacement_obligations; a public.replacement_assignments; v_sn text := public._sn(p_serial); v_res jsonb;
BEGIN
  v_hash := md5(concat_ws('|', p_obligation_id, v_sn, p_result, p_electrical_ok, p_exemption_reason));
  v_replay := public._receipt_replay(p_key, 'rep_record_qc', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_result NOT IN ('PASS','FAIL') THEN PERFORM public._rp_fail('RP422', 'result must be PASS or FAIL'); END IF;
  SELECT * INTO o FROM public.replacement_obligations WHERE id = p_obligation_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public._rp_fail('RP404', 'no such replacement obligation'); END IF;
  SELECT * INTO a FROM public.replacement_assignments WHERE obligation_id = o.id AND released_at IS NULL AND completed_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN PERFORM public._rp_fail('RP422', 'no unit is reserved for this case, so there is nothing to test'); END IF;
  IF a.outgoing_sn <> v_sn THEN
    PERFORM public._rp_fail('RP422', 'this test is for ' || COALESCE(v_sn, 'no serial') || ' but the unit going out is ' || a.outgoing_sn || ': a different unit''s test does not count');
  END IF;
  IF p_result = 'PASS' AND COALESCE(p_electrical_ok, false) = false AND (p_exemption_reason IS NULL OR btrim(p_exemption_reason) = '') THEN
    PERFORM public._rp_fail('RP422', 'an electrical safety result is required to pass (or an authorised exemption with a reason)');
  END IF;
  PERFORM public._append_event(v_sn, 'QC_RESULT', p_actor, p_readiness => CASE p_result WHEN 'PASS' THEN 'READY' ELSE 'NEEDS_WORK' END,
                               p_obligation => o.id, p_reason => p_result, p_notes => p_exemption_reason, p_command => p_key);
  UPDATE public.replacement_obligations
     SET status = CASE p_result WHEN 'PASS' THEN 'READY_TO_SHIP' ELSE 'QC_PENDING' END, version = version + 1
   WHERE id = o.id RETURNING * INTO o;
  v_res := jsonb_build_object('ok', true, 'obligation_id', o.id, 'status', o.status, 'version', o.version, 'result', p_result);
  RETURN public._receipt_save(p_key, 'rep_record_qc', v_hash, v_res, p_actor);
END $$;

-- The unit leaves. The scanned serial must be the reserved one. This is the only way an obligation
-- becomes FULFILLED (policy: dispatch fulfils; change here if delivery confirmation is required).
CREATE OR REPLACE FUNCTION public.rep_dispatch(
  p_key text, p_obligation_id uuid, p_scanned_sn text, p_expected_version integer DEFAULT NULL,
  p_tracking text DEFAULT NULL, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; o public.replacement_obligations; a public.replacement_assignments; st public.serial_current_state;
        v_sn text := public._sn(p_scanned_sn); v_open int; v_res jsonb;
BEGIN
  v_hash := md5(concat_ws('|', p_obligation_id, v_sn, p_expected_version, p_tracking));
  v_replay := public._receipt_replay(p_key, 'rep_dispatch', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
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
  IF COALESCE(st.location, 'UNKNOWN') NOT IN ('TRT_STOCK','QC_BENCH','SHIPPING') THEN
    PERFORM public._rp_fail('RP422', v_sn || ' is recorded at ' || COALESCE(st.location, 'UNKNOWN') || ': it must be in stock, at QC or at shipping to go out');
  END IF;
  SELECT count(*) INTO v_open FROM public.stock_episodes WHERE app_sn = v_sn AND exited_at IS NULL;
  IF v_open > 0 THEN PERFORM public._append_event(v_sn, 'STOCK_EXITED', p_actor, p_obligation => o.id, p_reason => 'DISPATCHED', p_command => p_key); END IF;
  PERFORM public._append_event(v_sn, 'DISPATCHED', p_actor, p_to => 'IN_TRANSIT', p_assignment => 'CLINIC', p_clinic => o.clinic_name,
                               p_obligation => o.id, p_reason => 'REPLACEMENT_DISPATCHED', p_notes => p_tracking, p_command => p_key);
  UPDATE public.replacement_assignments SET completed_at = now() WHERE id = a.id;
  UPDATE public.replacement_obligations SET status = 'FULFILLED', fulfilled_at = now(), version = version + 1 WHERE id = o.id RETURNING * INTO o;
  v_res := jsonb_build_object('ok', true, 'obligation_id', o.id, 'status', o.status, 'version', o.version, 'dispatched', v_sn, 'to', o.clinic_name);
  RETURN public._receipt_save(p_key, 'rep_dispatch', v_hash, v_res, p_actor);
END $$;

-- Cancel an open case. Releases any reservation; never moves the original; keeps all history.
CREATE OR REPLACE FUNCTION public.rep_cancel(
  p_key text, p_obligation_id uuid, p_reason text, p_expected_version integer DEFAULT NULL, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; o public.replacement_obligations; a public.replacement_assignments; v_res jsonb;
BEGIN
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
  END IF;
  UPDATE public.replacement_obligations SET status = 'CANCELLED', cancelled_at = now(), cancel_reason = p_reason, version = version + 1
   WHERE id = o.id RETURNING * INTO o;
  v_res := jsonb_build_object('ok', true, 'obligation_id', o.id, 'status', o.status, 'version', o.version);
  RETURN public._receipt_save(p_key, 'rep_cancel', v_hash, v_res, p_actor);
END $$;

-- Fix a mistake without erasing it: the wrong event stays, and stops counting.
CREATE OR REPLACE FUNCTION public.serial_correct(
  p_key text, p_event_id uuid, p_reason text, p_to_location text DEFAULT NULL, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; e public.serial_events; v_new uuid; v_res jsonb;
BEGIN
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

-- ── 7. Read-only: what the existing data looks like through this model (writes nothing) ────
-- For review before any backfill. Classifies today's jobs; changes nothing.
CREATE OR REPLACE FUNCTION public.rep_backfill_report()
RETURNS TABLE(request_id text, clinic_name text, app_sn text, status text, work_done text, classification text, note text)
LANGUAGE sql STABLE AS $$
  SELECT s.request_id, s.clinic_name, s.app_sn, s.status, s.work_done,
    CASE
      WHEN s.status = 'stocked' AND lower(btrim(s.clinic_name)) NOT LIKE '%trt%stock%'
        THEN 'STOCK_UNIT_WITH_CLINIC_NAME'
      WHEN s.status IN ('waiting_replacement','backlog') AND upper(coalesce(s.work_done,'')) = 'REPAIR-SENT TO MTS'
        THEN 'WAITING_FOR_MTS_NOT_AN_OBLIGATION'
      WHEN s.status IN ('waiting_replacement','backlog')
           AND upper(coalesce(s.work_done,'')) IN ('REPLACEMENT','REPLACEMENT FOR APP NOT HERE','REPAIR-REPLACEMENT','UPGRADE TO')
           AND coalesce(s.replacement_sn,'') = ''
        THEN 'OPEN_REPLACEMENT_OBLIGATION'
      ELSE 'NONE'
    END,
    CASE
      WHEN s.status = 'stocked' AND lower(btrim(s.clinic_name)) NOT LIKE '%trt%stock%'
        THEN 'in the pile; "came from" would be ' || s.clinic_name
      ELSE NULL
    END
  FROM public.service_requests s
  WHERE s.voided IS NOT TRUE
$$;

-- Seeds the ledger with where TRT Stock units are TODAY (from current_stock_state), so they can be
-- reserved. Marked legacy_source, so imported facts are never mistaken for live movements.
-- Origin is deliberately not guessed: it stays unset ("origin not recorded"). Idempotent.
-- NOT run by this migration. A person runs it once, after reviewing rep_backfill_report().
CREATE OR REPLACE FUNCTION public.serial_backfill_from_stock(p_actor uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql AS $$
DECLARE r record; n integer := 0;
BEGIN
  FOR r IN SELECT app_sn, condition, entered_at FROM public.current_stock_state WHERE app_sn IS NOT NULL LOOP
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.serial_events WHERE app_sn = public._sn(r.app_sn));
    PERFORM public._append_event(r.app_sn, 'BACKFILL_STATE', p_actor, p_to => 'TRT_STOCK', p_assignment => 'TRT_STOCK',
              p_readiness => CASE r.condition WHEN 'ready' THEN 'READY' WHEN 'needs_work' THEN 'NEEDS_WORK'
                                              WHEN 'hold' THEN 'HOLD' WHEN 'quarantine' THEN 'HOLD' ELSE 'UNKNOWN' END,
              p_reason => 'backfill from current_stock_state', p_legacy => 'current_stock_state', p_occurred => r.entered_at);
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;
