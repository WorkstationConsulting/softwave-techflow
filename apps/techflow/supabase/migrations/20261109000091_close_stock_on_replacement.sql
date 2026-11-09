-- 91: a unit used as a replacement leaves TRT Stock (Isaac 2026-11-09, OP155004113).
-- 4113 passed Final QC and shipped to a clinic as a replacement on 2026-10-21, but its open stock record stayed 'ready' for 19 days. Nothing in the app closed it.
-- This trigger closes the open stock_records row of a serial the moment it is named as the replacement_sn of a job, whichever screen or path wrote it.
-- Rules: only when the replacement serial is set or CHANGED (a later re-save of the same job never touches a record that was opened afterwards, e.g. the unit came back to stock);
-- not for voided jobs; not when the replacement serial equals the job's own App SN (the normal "replacement for app not here" shape); it can never block a save (any error is swallowed).
-- NOT backfilled: 128 older open records (127 shipped, 1 in progress) are listed for Isaac in docs, not changed here.
-- Rollback: 20261109000091_close_stock_on_replacement_ROLLBACK.sql
CREATE OR REPLACE FUNCTION public.close_stock_on_replacement() RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.voided IS TRUE THEN RETURN NEW; END IF;
  IF NEW.replacement_sn IS NULL OR btrim(NEW.replacement_sn) = '' THEN RETURN NEW; END IF;
  IF upper(btrim(NEW.replacement_sn)) = upper(btrim(coalesce(NEW.app_sn, ''))) THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.replacement_sn IS NOT DISTINCT FROM NEW.replacement_sn THEN RETURN NEW; END IF;
  BEGIN
    UPDATE public.stock_records SET exited_at = now()
     WHERE exited_at IS NULL AND upper(btrim(app_sn)) = upper(btrim(NEW.replacement_sn));
  EXCEPTION WHEN OTHERS THEN
    NULL; -- never block saving a job over stock bookkeeping
  END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_close_stock_on_replacement ON public.service_requests;
CREATE TRIGGER trg_close_stock_on_replacement
  AFTER INSERT OR UPDATE OF replacement_sn ON public.service_requests
  FOR EACH ROW EXECUTE FUNCTION public.close_stock_on_replacement();
