-- 99: Row highlights for the Billing Log screen (Isaac 2026-11-21: "the highlighting tool, the screen is enough").
-- A person with a pencil on the Billing Log colours a row (yellow, green, blue or red) so the team sees which lines have been looked at. Nothing here touches billing, exports or any
-- existing table: it is one new table, read and written by signed-in company users. The app works without it (colours then stay on that computer only, and it says so).
-- Applied manually by Tobiloba. Rollback: 20261121000099_row_highlights_ROLLBACK.sql
BEGIN;

CREATE TABLE IF NOT EXISTS public.row_highlights (
  row_key  text PRIMARY KEY,                 -- the record id, or "<record id>|rts" for Taylor's Return to Stock line
  color    text NOT NULL CHECK (color IN ('yellow', 'green', 'blue', 'red')),
  set_by   text,
  set_at   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.row_highlights ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS row_highlights_read ON public.row_highlights;
CREATE POLICY row_highlights_read ON public.row_highlights FOR SELECT USING (is_softwavetrt_user());
DROP POLICY IF EXISTS row_highlights_add ON public.row_highlights;
CREATE POLICY row_highlights_add ON public.row_highlights FOR INSERT WITH CHECK (is_softwavetrt_user());
DROP POLICY IF EXISTS row_highlights_change ON public.row_highlights;
CREATE POLICY row_highlights_change ON public.row_highlights FOR UPDATE USING (is_softwavetrt_user()) WITH CHECK (is_softwavetrt_user());
DROP POLICY IF EXISTS row_highlights_remove ON public.row_highlights;
CREATE POLICY row_highlights_remove ON public.row_highlights FOR DELETE USING (is_softwavetrt_user());

COMMIT;
