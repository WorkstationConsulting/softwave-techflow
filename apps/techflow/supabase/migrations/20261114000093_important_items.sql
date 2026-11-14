-- 93: the Important list (Isaac 2026-11-13/14): apps people flag to keep an eye on, with a reason, shown under each technician's Active Jobs.
-- PURELY ADDITIVE: one new table, nothing existing is edited, no trigger, no change to billing. The app works without it (the section simply does not appear).
-- An entry can be for an app that is in the building or for a serial that is not here yet (app_sn is just text; no foreign key to applicators).
-- When someone picks that serial up for a job, the app links the entry to that job (request_id) and marks it linked; the entry then follows the job's clinic and serial.
-- reason is one of the six choices from the Important spreadsheet drop-down.
-- Rollback: 20261114000093_important_items_ROLLBACK.sql
CREATE TABLE IF NOT EXISTS public.important_items (
  item_id     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_sn      text,
  reason      text NOT NULL CHECK (reason IN ('HERE','REPLACING APP HERE','REPLACING APP NOT HERE','NEW APPLICATOR','USED APPLICATOR','REPLACING APPLICATOR LOST IN TRANSIT')),
  note        text,
  added_by    uuid NOT NULL REFERENCES public.users(user_id),
  for_user    uuid REFERENCES public.users(user_id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open','linked','closed')),
  request_id  text REFERENCES public.service_requests(request_id),
  linked_at   timestamptz,
  closed_at   timestamptz
);
CREATE INDEX IF NOT EXISTS important_items_open_idx ON public.important_items (status, for_user);
CREATE INDEX IF NOT EXISTS important_items_sn_idx ON public.important_items (app_sn);
ALTER TABLE public.important_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS authenticated_softwavetrt ON public.important_items;
CREATE POLICY authenticated_softwavetrt ON public.important_items FOR ALL USING (public.is_softwavetrt_user());
