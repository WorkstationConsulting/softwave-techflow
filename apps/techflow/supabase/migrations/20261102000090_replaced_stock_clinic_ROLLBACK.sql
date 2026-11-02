-- Rollback of 20261102000090_replaced_stock_clinic.sql. Drops the optional column (the clinic names typed into it are lost; the rest of each row stays).
ALTER TABLE public.clinic_replaced_stock DROP COLUMN IF EXISTS replaced_clinic;
