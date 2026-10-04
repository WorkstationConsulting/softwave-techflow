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
$function$
