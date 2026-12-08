-- Migration 101: the audit log records EVERY change to the shop's records, not only what a button remembers to write (Isaac 2026-12-08, OP155S003548).
-- Until now each button wrote its own audit row from the browser, best effort. A change made any other way, or a button that forgot, left no trace.
-- This adds, inside the database itself:
--   1. audit_person()          who is acting (the person signed in on the workstation, passed by the page), or NULL for a back-end change
--   2. audit_record_change()   one row for every insert, update (the fields that changed, old -> new) and delete on the shop's tables
--   3. audit_fill_context()    a row written by the page without a serial gets it from its job, and a bare "Job claimed" gets the clinic
-- Rows made by 2 use the new category 'record'. The audit log stays append-only (its no-update / no-delete rules are untouched).
-- A failure inside these triggers never blocks a real save (it raises a WARNING). Purely additive; the ROLLBACK drops only what is created here.
-- Back-end changes (no signed-in person) are marked "(back end)" so they can be told apart from staff work.

ALTER TABLE audit_log DROP CONSTRAINT IF EXISTS audit_log_category_check;
ALTER TABLE audit_log ADD CONSTRAINT audit_log_category_check
  CHECK (category = ANY (ARRAY['qc','work','ship','mts','repair','billing','void','system','cart','record']));

CREATE OR REPLACE FUNCTION audit_person() RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE h text; v text;
BEGIN
  BEGIN h := current_setting('request.headers', true); EXCEPTION WHEN others THEN h := NULL; END;
  IF h IS NULL OR h = '' THEN RETURN NULL; END IF;
  BEGIN v := substring(((h::json)->>'x-client-info') from 'person/([0-9a-fA-F-]{36})'); EXCEPTION WHEN others THEN v := NULL; END;
  IF v IS NULL THEN RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM users WHERE user_id = v::uuid) THEN RETURN v::uuid; END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION audit_record_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  o jsonb; n jsonb; j jsonb; k text; ch text := ''; who uuid; act text; req text; sn text; clinic text; sw int; role_t text; det text;
  skip text[] := ARRAY['updated_at'];
  secret text := 'pin|hash|password|token|secret';
BEGIN
  BEGIN
    IF TG_OP = 'DELETE' THEN j := to_jsonb(OLD); ELSE j := to_jsonb(NEW); END IF;
    IF TG_OP = 'UPDATE' THEN
      o := to_jsonb(OLD); n := to_jsonb(NEW);
      FOR k IN SELECT key FROM jsonb_each(n) LOOP
        IF k = ANY (skip) OR k ~* secret THEN CONTINUE; END IF;
        IF n->k IS DISTINCT FROM o->k THEN
          ch := ch || CASE WHEN ch = '' THEN '' ELSE '; ' END || k || ': ' || left(coalesce(o->>k, '(blank)'), 100) || ' -> ' || left(coalesce(n->>k, '(blank)'), 100);
        END IF;
      END LOOP;
      IF ch = '' THEN RETURN NULL; END IF;       -- nothing that matters changed
    END IF;
    req := j->>'request_id';
    sn := coalesce(nullif(j->>'app_sn', ''), nullif(j->>'replacement_sn', ''));
    clinic := coalesce(j->>'clinic_name', j->>'clinic');
    IF (j->>'swid') ~ '^[0-9]{1,9}$' THEN sw := (j->>'swid')::int; END IF;
    IF req IS NULL AND TG_TABLE_NAME = 'void_records' AND (j->>'entity_type') = 'service_request' THEN req := j->>'entity_id'; END IF;
    IF sn IS NULL AND req IS NOT NULL THEN SELECT coalesce(nullif(app_sn, ''), replacement_sn) INTO sn FROM service_requests WHERE request_id = req; END IF;
    who := audit_person();
    IF who IS NOT NULL THEN SELECT role INTO role_t FROM users WHERE user_id = who; END IF;
    act := CASE TG_OP WHEN 'INSERT' THEN 'Record created' WHEN 'DELETE' THEN 'Record deleted' ELSE 'Record changed' END || ' (' || TG_TABLE_NAME || ')';
    IF TG_OP = 'UPDATE' THEN det := ch;
    ELSE
      det := '';
      FOR k IN SELECT key FROM jsonb_each(j) LOOP
        IF k = ANY (skip) OR k ~* secret OR j->>k IS NULL OR j->>k = '' THEN CONTINUE; END IF;
        det := det || CASE WHEN det = '' THEN '' ELSE '; ' END || k || ': ' || left(j->>k, 100);
      END LOOP;
    END IF;
    det := left(coalesce(clinic, '') || CASE WHEN clinic IS NULL THEN '' ELSE ' | ' END || det || CASE WHEN who IS NULL THEN ' (back end)' ELSE '' END, 3000);
    INSERT INTO audit_log (actor, role_at_time, category, action, detail, request_id, app_sn, swid, entity_type)
    VALUES (who, role_t, 'record', act, det, req, sn, sw, TG_TABLE_NAME);
  EXCEPTION WHEN others THEN
    RAISE WARNING 'audit_record_change failed on %: %', TG_TABLE_NAME, SQLERRM;
  END;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION audit_fill_context() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s record;
BEGIN
  BEGIN
    IF NEW.request_id IS NOT NULL AND NEW.category <> 'record' THEN
      SELECT coalesce(nullif(app_sn, ''), replacement_sn) AS sn, clinic_name, app_type INTO s FROM service_requests WHERE request_id = NEW.request_id;
      IF FOUND THEN
        IF coalesce(NEW.app_sn, '') = '' THEN NEW.app_sn := s.sn; END IF;
        IF s.clinic_name IS NOT NULL THEN
          IF coalesce(NEW.detail, '') = '' THEN NEW.detail := s.clinic_name || coalesce(' · ' || s.app_type, '');
          ELSIF position(lower(s.clinic_name) in lower(NEW.detail)) = 0 AND NEW.action IN ('Job claimed', 'Claimed from TRT Stock', 'Ad-hoc entry created', 'Work saved', 'Sent to Final QC', 'Shipped') THEN
            NEW.detail := NEW.detail || ' · ' || s.clinic_name;
          END IF;
        END IF;
      END IF;
    END IF;
  EXCEPTION WHEN others THEN
    RAISE WARNING 'audit_fill_context failed: %', SQLERRM;
  END;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_audit_fill_context ON audit_log;
CREATE TRIGGER trg_audit_fill_context BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION audit_fill_context();

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['service_requests','billing_entries','stock_records','priority_alerts','applicators','qc_events','void_records','correction_records','mts_events','recharge_generations','cartridge_shipments'] LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_record ON public.%I', t);
      EXECUTE format('CREATE TRIGGER trg_audit_record AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION audit_record_change()', t);
    END IF;
  END LOOP;
END $$;
