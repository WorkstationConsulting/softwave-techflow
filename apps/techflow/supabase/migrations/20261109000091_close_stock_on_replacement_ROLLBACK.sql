-- Rollback of 20261109000091_close_stock_on_replacement.sql. Removes the trigger and function. Stock records it already closed stay closed (their exited_at is not reverted).
DROP TRIGGER IF EXISTS trg_close_stock_on_replacement ON public.service_requests;
DROP FUNCTION IF EXISTS public.close_stock_on_replacement();
