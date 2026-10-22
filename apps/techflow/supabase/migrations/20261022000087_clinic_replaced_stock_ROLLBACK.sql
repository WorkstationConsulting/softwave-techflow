-- Rollback for 87: removes the Clinic Replaced TRT Stock table (and the rows in it). Nothing else depends on it.
BEGIN;
DROP TABLE IF EXISTS public.clinic_replaced_stock;
COMMIT;
