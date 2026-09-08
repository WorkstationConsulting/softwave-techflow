-- Client-requested (2026-09-08 call, relayed as a quick note): "for the
-- billing and spreadsheet -- ad hoc, work done, outcome, let everything
-- populate on the billing." Confirmed with Tobiloba the "ad hoc" piece
-- means a new column showing whether a row came from the Ad-Hoc
-- Entry/Quick Update form or a normal Check-In -- there was no way to
-- tell them apart on the export before this.
--
-- Purely additive, defaults every existing/new row to 'check_in' (the
-- normal path) -- only the two real Ad-Hoc call sites (saveQuickUpdate's
-- inline check-in-on-save, submitAdHocTrtStock) explicitly pass
-- 'ad_hoc'. No backfill needed: every row already in the table came
-- through a real Check-In screen (Ad-Hoc Entry didn't exist as a
-- check-in path until the 2026-08-19 merge), so defaulting them all to
-- 'check_in' is the true historical fact, not a guess.
ALTER TABLE service_requests
  ADD COLUMN IF NOT EXISTS entry_source text NOT NULL DEFAULT 'check_in';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_requests_entry_source_check') THEN
    ALTER TABLE service_requests ADD CONSTRAINT service_requests_entry_source_check
      CHECK (entry_source = ANY (ARRAY['check_in','ad_hoc']));
  END IF;
END $$;
