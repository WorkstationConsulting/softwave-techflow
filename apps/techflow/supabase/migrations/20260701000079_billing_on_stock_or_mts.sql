-- Clean fix for the stock/MTS billing gap.
--
-- Client-requested 2026-09-26 (Isaac): "Let's do the clean fix for the stock
-- and return to stock, they should be creating a billing record."
--
-- Root cause (confirmed by reading the live trigger): auto_create_billing()
-- only fires on a qc_events row with is_final_pass = TRUE. A Final QC pass is
-- the ONLY thing in this system that creates a billing_entries row. So a unit
-- routed straight to TRT Stock or straight to MTS -- which never gets a real
-- Final QC pass -- never got billed, which is exactly why techs were sending
-- BOTH a stock/MTS ticket AND its replacement ticket through Final QC: it was
-- the only way to make the stock/MTS side show up on the accounting export.
-- That is very likely the actual root cause of the duplicate-ticket problem
-- items 1/21 (merge) and the Final QC over-count were built to clean up.
--
-- This adds a SECOND, independent trigger on service_requests itself that
-- creates the billing_entries row the moment a ticket's status becomes
-- 'stocked' or 'to_mts', with no Final QC pass required. It does not touch
-- auto_create_billing() or its trigger at all -- that path keeps working
-- exactly as it does today for every other route.
--
-- Verified against all 101 real stocked/to_mts rows (see
-- scratchpad/dryrun_billing_trigger.js) before this was written: 0 would
-- violate a constraint. 30 already have a billing row (from having ALSO gone
-- through Final QC, the old way) and are silently skipped by ON CONFLICT DO
-- NOTHING -- the same idempotency guard the existing Final-QC trigger uses,
-- so having both trigger paths fire on the same ticket can never double-bill.
--
-- billing_created_by is NOT NULL on billing_entries. NEW.technician is the
-- first choice; it is null on 3 real rows of the 101 (units routed straight
-- from intake with no tech assigned yet), so this falls back to
-- NEW.checked_in_by, which is NOT NULL on every row in the table.
--
-- Deliberately NOT retroactive: this only fires when a ticket TRANSITIONS
-- into 'stocked'/'to_mts' (checked with IS DISTINCT FROM on UPDATE, and
-- unconditionally on INSERT since there is no prior state to compare). The
-- 61 tickets that already sit at stocked/to_mts today and have never been
-- billed are NOT touched by this migration -- billing 61 units retroactively
-- is a separate decision (money Amanda may already have reconciled some
-- other way), not a side effect of a schema fix. Ask Isaac/Amanda explicitly
-- before backfilling those.

CREATE OR REPLACE FUNCTION public.auto_create_billing_on_stock_or_mts()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  cust customers%ROWTYPE;
  tech_name TEXT;
  b_type TEXT;
  created_by UUID;
BEGIN
  IF NEW.voided = FALSE
     AND NEW.status IN ('stocked', 'to_mts')
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN

    SELECT * INTO cust FROM customers WHERE swid = NEW.swid;
    SELECT name INTO tech_name FROM users WHERE user_id = NEW.technician;
    created_by := COALESCE(NEW.technician, NEW.checked_in_by);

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
      created_by, 'READY', 'NOT_REQUIRED', b_type
    ) ON CONFLICT (request_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_auto_billing_stock_mts ON public.service_requests;
CREATE TRIGGER trg_auto_billing_stock_mts
  AFTER INSERT OR UPDATE ON public.service_requests
  FOR EACH ROW EXECUTE FUNCTION auto_create_billing_on_stock_or_mts();
