-- Return to Stock check-in: hold the bill until someone presses "Return to stock and bill".
--
-- Client-requested 2026-11-02 (Isaac, call): a unit Taylor checks in to TRT Stock must NOT bill by itself. It waits for the provider sheet; when the
-- sheet link is added (or billing without one is confirmed) a blue "Return to stock and bill" button bills it. Today migration 79's trigger bills
-- the moment a ticket is inserted as 'stocked'.
--
-- What this does, and only this:
--   1. adds service_requests.billing_hold (boolean, NOT NULL, default false). Every existing row and every existing code path is false = unchanged.
--   2. changes the migration-79 trigger function so that a ticket with billing_hold = true is NOT billed while it stays in the status it was checked in
--      with, and IS billed the moment billing_hold goes true -> false (the button).
--   3. safety: if a held ticket changes status (someone grabs it from stock and later completes it) it bills on that transition exactly as before,
--      so a held unit can never silently end up with no billing line.
-- Nothing is backfilled and no existing row is touched. billing_entries is untouched (still UNIQUE(request_id), ON CONFLICT DO NOTHING).
-- Needs Amanda's sign-off before it is used in production: it changes WHEN these lines appear on the export, not what they say or cost.
-- Rollback: 20261102000089_rts_billing_hold_ROLLBACK.sql (restores the live function text exactly).

ALTER TABLE public.service_requests ADD COLUMN IF NOT EXISTS billing_hold boolean NOT NULL DEFAULT false;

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
     AND NOT (NEW.billing_hold AND (TG_OP = 'INSERT' OR OLD.status IS NOT DISTINCT FROM NEW.status))
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status OR OLD.billing_hold) THEN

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
