-- Undo for 20260701000079_billing_on_stock_or_mts.sql.
--
-- Safe at any time: it only removes the trigger and function. It does NOT
-- delete any billing_entries rows the trigger already created -- those are
-- real billing records by the time they exist, same as any other billing
-- entry, and deleting billing data is not something a schema rollback should
-- ever do silently. If a specific entry needs to be voided, void it through
-- the normal Billing Log void flow, one row at a time, with a reason.

BEGIN;

DROP TRIGGER IF EXISTS trg_auto_billing_stock_mts ON public.service_requests;
DROP FUNCTION IF EXISTS public.auto_create_billing_on_stock_or_mts();

COMMIT;
