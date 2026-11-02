-- Rollback of 20261102000089_rts_billing_hold.sql. Restores the migration-79 function text exactly as it was live on 2026-11-02, then drops the column.
-- It refuses to run while any ticket is still being held: those units have no billing line yet, and dropping the hold would leave them unbilled forever.
-- Bill or void them first (the app's "Return to stock and bill" button), then run this.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.service_requests sr WHERE sr.billing_hold AND NOT EXISTS (SELECT 1 FROM public.billing_entries b WHERE b.request_id = sr.request_id)) THEN
    RAISE EXCEPTION 'Some Return to Stock units are still waiting to be billed. Bill them in the app first, then run this rollback.';
  END IF;
END $$;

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

ALTER TABLE public.service_requests DROP COLUMN IF EXISTS billing_hold;
