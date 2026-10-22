-- 87: Clinic Replaced TRT Stock (Isaac 2026-10-22).
-- When Taylor checks a unit into TRT Stock she is asked "has it already been replaced?". The answer (who it came from, which serial replaced it, or N/A)
-- goes in this separate table so the company can cross-reference replaced apps over time. It is deliberately NOT tied to any client record, serial history or billing:
-- request_id is only a note of which stock record the check-in created.
-- Purely additive: a new table. No existing table, trigger or function is touched. The app works without it (the tab explains it is not set up yet).
BEGIN;

CREATE TABLE IF NOT EXISTS public.clinic_replaced_stock (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at          timestamptz NOT NULL DEFAULT now(),
  created_by          uuid REFERENCES public.users(user_id),
  received_serial     text,
  received_from_clinic text,
  replaced_by_serial  text NOT NULL DEFAULT 'N/A',
  request_id          text
);

ALTER TABLE public.clinic_replaced_stock ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS clinic_replaced_stock_read ON public.clinic_replaced_stock;
CREATE POLICY clinic_replaced_stock_read ON public.clinic_replaced_stock FOR SELECT USING (is_softwavetrt_user());
DROP POLICY IF EXISTS clinic_replaced_stock_add ON public.clinic_replaced_stock;
CREATE POLICY clinic_replaced_stock_add ON public.clinic_replaced_stock FOR INSERT WITH CHECK (is_softwavetrt_user());
-- No update or delete policy on purpose: entries are a record, not something the app edits.

COMMIT;
