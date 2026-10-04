-- 2026-10-04. Flow switches and the remaining items of Isaac's implementation brief.
-- Needs migration 83. Rolls back with 20260701000084_..._ROLLBACK.sql (run it BEFORE the 83 rollback).
--
-- EVERY change to how the shop works is behind a switch in ledger_settings, and EVERY switch's default leaves the
-- live behaviour exactly as it is today. Nothing here changes anything until a person flips a switch:
--   billing_source   'qc' (today)  | 'service'   when the billing line is created
--   service_gate     'off' (today) | 'log' | 'enforce'   server-side REPAIR / REFURB required-field check
--   verify_identity  'off' (today) | 'on'        commands require a database-verified sign-in, not just a named person
--   mirror           'off'         | 'on'        (from 83) the live screens also record into the ledger
-- Flip one with:  update public.ledger_settings set value = '<new>' where key = '<name>';   and back the same way.
--
-- The two billing functions and the new triggers touch LIVE tables (billing_entries, service_requests). That is why they
-- default to doing exactly what the old code did, and why the rollback restores the original function text.

DO $$ BEGIN
  IF to_regclass('public.ledger_settings') IS NULL OR to_regclass('public.serial_events') IS NULL THEN
    RAISE EXCEPTION 'apply migration 83 first';
  END IF;
END $$;

INSERT INTO public.ledger_settings(key, value) VALUES ('billing_source', 'qc'), ('service_gate', 'off'), ('verify_identity', 'off')
  ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public._setting(p_key text, p_default text) RETURNS text LANGUAGE sql STABLE AS
  $$ SELECT COALESCE((SELECT value FROM public.ledger_settings WHERE key = p_key), p_default) $$;

-- ═══ 1. Billing: QC records QC; the service is recorded when the work is done ═══════════════
-- billing_source = 'qc' (default): byte-for-byte the old behaviour (the billing line is created when Final QC passes).
-- billing_source = 'service': the billing line is created when the work is completed (status pending_final_qc) as
--   WAITING_FINAL_QC / PENDING, and the QC pass only turns it READY / PASSED. QC no longer decides whether the service
--   was recorded. If a unit somehow reaches a pass with no line yet, the pass still creates it, as before.
CREATE OR REPLACE FUNCTION public.auto_create_billing()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  sr service_requests%ROWTYPE;
  cust customers%ROWTYPE;
  tech_name TEXT;
  b_type TEXT;
BEGIN
  IF NEW.is_final_pass = TRUE AND (TG_OP = 'INSERT' OR OLD.is_final_pass = FALSE) THEN
    IF public._setting('billing_source', 'qc') = 'service' THEN
      UPDATE billing_entries SET billing_status = 'READY', final_qc_status = 'PASSED'
       WHERE request_id = NEW.request_id AND billing_status = 'WAITING_FINAL_QC';
      IF FOUND THEN RETURN NEW; END IF;
    END IF;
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
$function$;

CREATE OR REPLACE FUNCTION public.auto_create_billing_on_service_done()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  cust customers%ROWTYPE;
  tech_name TEXT;
  b_type TEXT;
BEGIN
  IF public._setting('billing_source', 'qc') = 'service'
     AND NEW.voided = FALSE
     AND NEW.status = 'pending_final_qc'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN
    BEGIN
      SELECT * INTO cust FROM customers WHERE swid = NEW.swid;
      SELECT name INTO tech_name FROM users WHERE user_id = NEW.technician;
      b_type := CASE
        WHEN NEW.clinic_name = 'TRT Stock' THEN 'TRT_STOCK_SERVICE'
        WHEN NEW.work_done IN ('REPLACEMENT','REPAIR-REPLACEMENT','REPLACEMENT FOR APP NOT HERE') THEN 'CUSTOMER_REPLACEMENT'
        WHEN NEW.work_done = 'UPGRADE TO' THEN 'CUSTOMER_UPGRADE'
        WHEN NEW.work_done = 'NEW APP' THEN 'CUSTOMER_NEW_APP'
        ELSE 'CUSTOMER_SERVICE'
      END;
      INSERT INTO billing_entries (
        request_id, swid, customer_id_stacey, clinic_name, doctor_name,
        app_type, app_sn, work_done, replacement_sn,
        customer_reported_shock, actual_shock_count, parts_replaced,
        tech_notes, technician, cartridges_sent, cartridge_notes,
        billing_created_by, billing_status, final_qc_status, billing_type
      ) VALUES (
        NEW.request_id, NEW.swid, cust.customer_id_stacey, NEW.clinic_name, NEW.doctor_name,
        NEW.app_type, NEW.app_sn, NEW.work_done, NEW.replacement_sn,
        NEW.customer_reported_shock, NEW.actual_shock_count, NEW.parts_replaced,
        NEW.tech_notes, tech_name, COALESCE(NEW.cartridges_sent, '0'), NEW.cartridge_notes,
        COALESCE(NEW.technician, NEW.checked_in_by), 'WAITING_FINAL_QC', 'PENDING', b_type
      ) ON CONFLICT (request_id) DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
      -- never block a live work save over bookkeeping: the Final QC pass still creates the line if this did not
      RAISE WARNING 'auto_create_billing_on_service_done skipped for %: %', NEW.request_id, SQLERRM;
    END;
  END IF;
  RETURN NEW;
END;
$function$;
DROP TRIGGER IF EXISTS trg_auto_billing_service_done ON public.service_requests;
CREATE TRIGGER trg_auto_billing_service_done AFTER INSERT OR UPDATE ON public.service_requests
  FOR EACH ROW EXECUTE FUNCTION public.auto_create_billing_on_service_done();

-- ═══ 2. Server-side service gate (the brief's T26) ═════════════════════════════════════════
-- The app already refuses to send an incomplete REFURB / REPAIR job to Final QC; this makes the database say the same,
-- so a direct call cannot bypass it. Mirrors the app's own rules exactly:
--   REFURB, REPAIR-REFURB: actual shock count, outgoing shock count, El_Pos and reference drive levels 11-16 all filled in
--       (unless a recharge sheet already exists for the unit, as the app allows for stock units)
--   REPAIR, REPAIR-REFURB: at least one replaced part that is not the electrode and not "no problem found"
-- service_gate = 'off' (default) does nothing. 'log' only records what it WOULD have refused (service_gate_log). 'enforce' refuses.
CREATE TABLE IF NOT EXISTS public.service_gate_log (
  id         bigserial PRIMARY KEY,
  request_id text NOT NULL,
  app_sn     text,
  work_done  text,
  missing    text[] NOT NULL,
  mode       text NOT NULL,
  at         timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION public.service_gate() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_mode text := public._setting('service_gate', 'off'); w text; miss text[] := '{}'; v_has_sheet boolean := false; v_real_part boolean;
BEGIN
  IF v_mode = 'off' OR NEW.voided IS TRUE OR NEW.status IS DISTINCT FROM 'pending_final_qc' OR OLD.status IS NOT DISTINCT FROM 'pending_final_qc' THEN
    RETURN NEW;
  END IF;
  BEGIN
    w := upper(btrim(COALESCE(NEW.work_done, '')));
    IF w IN ('REFURB', 'REPAIR-REFURB') THEN
      SELECT EXISTS (SELECT 1 FROM public.recharge_generations g WHERE g.app_sn = NEW.app_sn AND NEW.app_sn IS NOT NULL) INTO v_has_sheet;
      IF NOT v_has_sheet THEN
        IF NULLIF(btrim(NEW.actual_shock_count::text), '') IS NULL THEN miss := array_append(miss, 'actual shock count'); END IF;
        IF NULLIF(btrim(NEW.outgoing_shock_count::text), '') IS NULL THEN miss := array_append(miss, 'outgoing shock count'); END IF;
        IF NULLIF(btrim(NEW.el_pos::text), '') IS NULL THEN miss := array_append(miss, 'El_Pos'); END IF;
        IF NULLIF(btrim(NEW.ref_drive_110::text), '') IS NULL OR NULLIF(btrim(NEW.ref_drive_1116::text), '') IS NULL THEN miss := array_append(miss, 'reference drive levels 11-16'); END IF;
      END IF;
    END IF;
    IF w IN ('REPAIR', 'REPAIR-REFURB') THEN
      SELECT EXISTS (SELECT 1 FROM unnest(string_to_array(COALESCE(NEW.parts_replaced, ''), ',')) t(x)
                      WHERE btrim(x) <> '' AND btrim(x) !~* '(electrode|no-?problem-?found)') INTO v_real_part;
      IF NOT v_real_part THEN miss := array_append(miss, 'the part that was replaced (other than the electrode)'); END IF;
    END IF;
    IF array_length(miss, 1) > 0 THEN
      INSERT INTO public.service_gate_log(request_id, app_sn, work_done, missing, mode) VALUES (NEW.request_id, NEW.app_sn, w, miss, v_mode);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'service_gate could not check %: %', NEW.request_id, SQLERRM;
    RETURN NEW;
  END;
  IF v_mode = 'enforce' AND array_length(miss, 1) > 0 THEN
    RAISE EXCEPTION 'cannot send % to Final QC: still missing %', w, array_to_string(miss, ', ') USING ERRCODE = 'RP422';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_service_gate ON public.service_requests;
CREATE TRIGGER trg_service_gate BEFORE UPDATE ON public.service_requests FOR EACH ROW EXECUTE FUNCTION public.service_gate();

-- ═══ 3. Electrical safety policy ═══════════════════════════════════════════════════════════
-- Which units need an electrical safety test is SoftWave's rule. It is a table, so changing the rule is one row, not code.
-- Seeded with what Final QC already does today: every unit going out is electrically tested. Most specific prefix wins.
CREATE TABLE IF NOT EXISTS public.qc_requirements (
  model_prefix text PRIMARY KEY,         -- '*' = every unit; or a serial prefix such as 'OW100'
  electrical_safety text NOT NULL CHECK (electrical_safety IN ('REQUIRED','NOT_REQUIRED')),
  note text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.qc_requirements(model_prefix, electrical_safety, note)
  VALUES ('*', 'REQUIRED', 'Matches what Final QC does today: every unit that goes out is electrically tested. Change or add a row to change the rule.')
  ON CONFLICT (model_prefix) DO NOTHING;
CREATE OR REPLACE FUNCTION public._es_policy(p_sn text, p_requested text) RETURNS text LANGUAGE sql STABLE AS $$
  -- A policy row decides. A caller can not talk its way out of it by asking for NOT_REQUIRED. Only if no row matches does the request stand.
  SELECT COALESCE((SELECT q.electrical_safety FROM public.qc_requirements q
                    WHERE q.model_prefix = '*' OR public._sn(p_sn) LIKE upper(q.model_prefix) || '%'
                    ORDER BY length(q.model_prefix) DESC LIMIT 1), p_requested)
$$;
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
  VALUES (v_sn, p_request_id, p_obligation_id, p_purpose, public._service_version(v_sn), public._es_policy(v_sn, p_es_applicability), p_actor)
  RETURNING * INTO c;
  SELECT * INTO st FROM public.serial_current_state WHERE app_sn = v_sn;
  IF COALESCE(st.readiness, 'UNKNOWN') NOT IN ('HOLD','RETIRED') THEN
    PERFORM public._append_event(v_sn, 'READINESS_SET', p_actor, p_readiness => 'QC_REQUIRED', p_obligation => p_obligation_id,
                                 p_reason => 'QC_REQUESTED', p_command => p_key);
  END IF;
  v_res := jsonb_build_object('ok', true, 'existing', false, 'cycle_id', c.id, 'status', c.status, 'service_version', c.service_version);
  RETURN public._receipt_save(p_key, 'qc_request_cycle', v_hash, v_res, p_actor);
END $$;

-- ═══ 4. Clinic identity ═════════════════════════════════════════════════════════════════════
-- SWID in customers is the clinic identity. Names are free text (one clinic appears under several spellings), so a name is
-- resolved to a SWID only by an exact match after tidying, or by a reviewed alias. Anything else stays unresolved (NULL).
CREATE TABLE IF NOT EXISTS public.clinic_aliases (
  alias_norm text PRIMARY KEY,
  swid       integer NOT NULL,
  evidence   text NOT NULL,
  reviewer   uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION public._clinic_norm(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT NULLIF(lower(regexp_replace(replace(replace(btrim(COALESCE(p, '')), '&amp;', '&'), '  ', ' '), '\s+', ' ', 'g')), '')
$$;
CREATE OR REPLACE FUNCTION public.resolve_clinic(p_name text) RETURNS integer LANGUAGE sql STABLE AS $$
  SELECT COALESCE(
    (SELECT a.swid FROM public.clinic_aliases a WHERE a.alias_norm = public._clinic_norm(p_name)),
    (SELECT c.swid FROM public.customers c WHERE public._clinic_norm(c.clinic_name) = public._clinic_norm(p_name)
       AND c.swid > 1 GROUP BY c.swid HAVING count(*) >= 1 LIMIT 1))
$$;
CREATE OR REPLACE FUNCTION public.obligation_set_clinic() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.clinic_swid IS NULL THEN NEW.clinic_swid := public.resolve_clinic(NEW.clinic_name); END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_obligation_clinic ON public.replacement_obligations;
CREATE TRIGGER trg_obligation_clinic BEFORE INSERT ON public.replacement_obligations FOR EACH ROW EXECUTE FUNCTION public.obligation_set_clinic();

-- ═══ 5. Serial identity: reviewed aliases, never blind merges ═══════════════════════════════
CREATE TABLE IF NOT EXISTS public.serial_aliases (
  alias_sn     text PRIMARY KEY,
  canonical_sn text NOT NULL,
  evidence     text NOT NULL,
  reviewer     uuid,
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (alias_sn <> canonical_sn)
);
CREATE OR REPLACE FUNCTION public.serial_canonical(p_sn text) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT COALESCE((SELECT a.canonical_sn FROM public.serial_aliases a WHERE a.alias_sn = public._sn(p_sn)), public._sn(p_sn))
$$;
CREATE OR REPLACE FUNCTION public.serial_timeline(p_sn text)
RETURNS TABLE(serial_seq integer, occurred_at timestamptz, recorded_at timestamptz, event_type text, from_location text, to_location text,
              assignment_type text, assigned_clinic text, source_clinic text, readiness text, request_id text, obligation_id uuid,
              reason_code text, notes text, is_corrected boolean, correction_of uuid, legacy_source text)
LANGUAGE sql STABLE AS $$
  -- A reviewed alias (a serial typed two ways that a person has confirmed are one unit) shows the whole story together.
  SELECT e.serial_seq, e.occurred_at, e.recorded_at, e.event_type, e.from_location, e.to_location, e.assignment_type, e.assigned_clinic,
         e.source_clinic, e.readiness, e.request_id, e.obligation_id, e.reason_code, e.notes,
         EXISTS (SELECT 1 FROM public.serial_events c WHERE c.correction_of = e.id), e.correction_of, e.legacy_source
    FROM public.serial_events e
   WHERE e.app_sn IN (SELECT public.serial_canonical(p_sn)
                      UNION SELECT a.alias_sn FROM public.serial_aliases a WHERE a.canonical_sn = public.serial_canonical(p_sn))
   ORDER BY e.occurred_at DESC, e.serial_seq DESC
$$;

-- A person resolves a quarantined serial. The service records are never edited: only the review outcome (and, for a
-- confirmed same-unit pair, an alias used to show one story) is stored.
CREATE OR REPLACE FUNCTION public.quarantine_resolve(
  p_key text, p_id uuid, p_resolution text, p_canonical_sn text DEFAULT NULL, p_note text DEFAULT NULL, p_actor uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE v_hash text; v_replay jsonb; q public.migration_quarantine; v_can text := public._sn(p_canonical_sn); v_res jsonb;
BEGIN
  PERFORM public._require(p_actor, 'manage');
  v_hash := md5(concat_ws('|', p_id, p_resolution, v_can, p_note));
  v_replay := public._receipt_replay(p_key, 'quarantine_resolve', v_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_resolution NOT IN ('ALIAS_OF', 'SEPARATE', 'IGNORE') THEN PERFORM public._rp_fail('RP422', 'resolution must be ALIAS_OF, SEPARATE or IGNORE'); END IF;
  SELECT * INTO q FROM public.migration_quarantine WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM public._rp_fail('RP404', 'no such review item'); END IF;
  IF q.status = 'RESOLVED' THEN PERFORM public._rp_fail('RP409', 'this item was already resolved'); END IF;
  IF p_resolution = 'ALIAS_OF' THEN
    IF v_can IS NULL OR q.app_sn IS NULL THEN PERFORM public._rp_fail('RP422', 'name the serial it is the same unit as'); END IF;
    IF v_can = public._sn(q.app_sn) THEN PERFORM public._rp_fail('RP422', 'a serial cannot be an alias of itself'); END IF;
    INSERT INTO public.serial_aliases(alias_sn, canonical_sn, evidence, reviewer)
      VALUES (public._sn(q.app_sn), v_can, COALESCE(NULLIF(btrim(p_note), ''), 'confirmed by a person during review'), p_actor)
      ON CONFLICT (alias_sn) DO NOTHING;
    INSERT INTO public.legacy_map(legacy_table, legacy_id, canonical_kind, canonical_id, evidence, confidence, batch, reviewer)
      VALUES ('service_requests.app_sn', public._sn(q.app_sn), 'serial', v_can, COALESCE(NULLIF(btrim(p_note), ''), 'confirmed by a person during review'), 'HIGH', 'review', p_actor)
      ON CONFLICT (legacy_table, legacy_id, canonical_kind) DO NOTHING;
  END IF;
  UPDATE public.migration_quarantine SET status = 'RESOLVED', resolution = p_resolution || COALESCE(': ' || NULLIF(btrim(p_note), ''), ''), resolved_by = p_actor WHERE id = p_id;
  v_res := jsonb_build_object('ok', true, 'id', p_id, 'resolution', p_resolution);
  RETURN public._receipt_save(p_key, 'quarantine_resolve', v_hash, v_res, p_actor);
END $$;

-- ═══ 6. Sign-in proof (optional) ════════════════════════════════════════════════════════════
-- The app calls ledger_session_start right after the person types their own password (the same check as sign-in).
-- With verify_identity = 'on', a command is accepted only from that person on that same workstation login, for 12 hours.
CREATE TABLE IF NOT EXISTS public.ledger_sessions (
  user_id    uuid NOT NULL,
  auth_uid   uuid,
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, auth_uid)
);
CREATE OR REPLACE FUNCTION public._auth_uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT COALESCE(NULLIF(current_setting('request.jwt.claim.sub', true), ''), (NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid
$$;
CREATE OR REPLACE FUNCTION public.ledger_session_start(p_user_id uuid, p_pin text) RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  IF NOT public.check_tech_pin(p_user_id, p_pin) THEN RETURN false; END IF;
  INSERT INTO public.ledger_sessions(user_id, auth_uid, started_at, expires_at) VALUES (p_user_id, public._auth_uid(), now(), now() + interval '12 hours')
    ON CONFLICT (user_id, auth_uid) DO UPDATE SET started_at = now(), expires_at = now() + interval '12 hours';
  DELETE FROM public.ledger_sessions WHERE expires_at < now() - interval '2 days';
  RETURN true;
END $$;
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
  -- Optional proof of WHO is at the keyboard (switch: ledger_settings.verify_identity = 'on'). The person's own password was checked by the
  -- database (ledger_session_start) on this very workstation sign-in, and only that pairing may act.
  IF public._setting('verify_identity', 'off') = 'on' THEN
    IF NOT EXISTS (SELECT 1 FROM public.ledger_sessions s WHERE s.user_id = p_actor AND s.auth_uid IS NOT DISTINCT FROM public._auth_uid() AND s.expires_at > now()) THEN
      PERFORM public._rp_fail('RP403', 'please sign in again so TechFlow can confirm it is you');
    END IF;
  END IF;
END $$;

-- ═══ 7. Shadow comparison: old screens versus the ledger, difference by difference ══════════
-- Every row is a place where the live data and the ledger disagree, with both answers. Read-only.
CREATE OR REPLACE FUNCTION public.shadow_differences()
RETURNS TABLE(kind text, reference text, legacy_says text, ledger_says text)
LANGUAGE sql STABLE AS $$
  SELECT 'STOCK_IN_OLD_ONLY', public._sn(cs.app_sn), 'in the TRT Stock pile',
         'ledger: ' || COALESCE((SELECT s.location FROM public.serial_current_state s WHERE s.app_sn = public._sn(cs.app_sn)), 'no record')
    FROM public.current_stock_state cs
   WHERE public._sn(cs.app_sn) IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.serial_current_state s WHERE s.app_sn = public._sn(cs.app_sn) AND s.location = 'TRT_STOCK')
  UNION ALL
  SELECT 'STOCK_IN_LEDGER_ONLY', s.app_sn, 'not in the TRT Stock pile', 'ledger: TRT Stock shelf'
    FROM public.serial_current_state s
   WHERE s.location = 'TRT_STOCK' AND NOT EXISTS (SELECT 1 FROM public.current_stock_state cs WHERE public._sn(cs.app_sn) = s.app_sn)
  UNION ALL
  SELECT 'CASE_IN_OLD_ONLY', b.request_id, b.clinic_name || ': waiting for a replacement', 'ledger: no case recorded'
    FROM public.rep_backfill_report() b
   WHERE b.classification = 'OPEN_REPLACEMENT_OBLIGATION'
     AND NOT EXISTS (SELECT 1 FROM public.replacement_obligations o WHERE o.origin_request_id = b.request_id AND o.status <> 'CANCELLED')
  UNION ALL
  SELECT 'CASE_IN_LEDGER_ONLY', COALESCE(o.origin_request_id, o.id::text), 'job is ' || COALESCE(sr.status, 'not found'), 'ledger: case is ' || o.status
    FROM public.replacement_obligations o
    LEFT JOIN public.service_requests sr ON sr.request_id = o.origin_request_id
   WHERE o.status NOT IN ('FULFILLED', 'CANCELLED') AND (sr.request_id IS NULL OR sr.voided IS TRUE OR sr.status NOT IN ('waiting_replacement', 'backlog', 'in_progress', 'checked_in', 'pending_final_qc'))
  UNION ALL
  SELECT 'DEPARTED_IN_OLD_ONLY', COALESCE(public._sn(NULLIF(sr.replacement_sn, '')), public._sn(sr.app_sn)), 'Scan to Ship confirmed on ' || to_char(be.confirmed_shipped_at, 'YYYY-MM-DD'),
         'ledger: ' || COALESCE((SELECT s.location FROM public.serial_current_state s WHERE s.app_sn = COALESCE(public._sn(NULLIF(sr.replacement_sn, '')), public._sn(sr.app_sn))), 'no record')
    FROM public.billing_entries be
    JOIN public.service_requests sr ON sr.request_id = be.request_id
   WHERE be.confirmed_shipped_at IS NOT NULL AND be.confirmed_shipped_at > now() - interval '30 days' AND be.voided IS NOT TRUE
     AND COALESCE(public._sn(NULLIF(sr.replacement_sn, '')), public._sn(sr.app_sn)) IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.serial_current_state s WHERE s.app_sn = COALESCE(public._sn(NULLIF(sr.replacement_sn, '')), public._sn(sr.app_sn)) AND s.location IN ('IN_TRANSIT', 'CLINIC'))
$$;
CREATE OR REPLACE FUNCTION public.shadow_summary() RETURNS TABLE(kind text, differences bigint)
LANGUAGE sql STABLE AS $$ SELECT d.kind, count(*) FROM public.shadow_differences() d GROUP BY d.kind ORDER BY 1 $$;

-- ═══ 8. Row-level security for the new tables ═══════════════════════════════════════════════
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['service_gate_log','qc_requirements','clinic_aliases','serial_aliases','ledger_sessions']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname='authenticated_softwavetrt') THEN
      EXECUTE format('CREATE POLICY "authenticated_softwavetrt" ON public.%I FOR ALL USING (is_softwavetrt_user())', t);
    END IF;
  END LOOP;
END $$;
