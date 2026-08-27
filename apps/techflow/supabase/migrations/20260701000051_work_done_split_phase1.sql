-- Work Done schema split -- Phase 1 (additive only), per
-- docs/WORK_DONE_MIGRATION_PLAN.md, decisions finalized by Isaac
-- 2026-08-27. Adds work_performed/outcome/shipment_context/
-- replacement_source to service_requests, backfills every existing row,
-- and creates stock_records for the core-return workflow (item 2's
-- schema, empty for now -- no historical stock lifecycle to backfill
-- into it, this table starts populated only going forward once the app
-- code that writes to it exists).
--
-- Purely additive: work_done is untouched, no app code reads these new
-- columns yet (that's phase 2+). Zero behavior change to the live app.

-- ── New columns on service_requests ─────────────────────────────────────
ALTER TABLE service_requests
  ADD COLUMN IF NOT EXISTS work_performed text,
  ADD COLUMN IF NOT EXISTS outcome text,
  ADD COLUMN IF NOT EXISTS shipment_context text,
  ADD COLUMN IF NOT EXISTS replacement_source text,
  -- Isaac: "Add a unknown_legacy value for work_performed, backfill the
  -- ambiguous rows with that plus a review flag" -- unknown_legacy is the
  -- value, this is the flag. Scoped to this migration's specific concern
  -- rather than a generic needs_review column that could get reused for
  -- unrelated things later.
  ADD COLUMN IF NOT EXISTS work_performed_needs_review boolean NOT NULL DEFAULT false;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_requests_work_performed_check') THEN
    ALTER TABLE service_requests ADD CONSTRAINT service_requests_work_performed_check
      CHECK (work_performed IS NULL OR work_performed = ANY (ARRAY['none','checked_cleaned','repair','refurb','repair_refurb','scrap_eval','unknown_legacy']));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_requests_outcome_check') THEN
    ALTER TABLE service_requests ADD CONSTRAINT service_requests_outcome_check
      CHECK (outcome IS NULL OR outcome = ANY (ARRAY['return_to_customer','exchange','to_stock','to_mts','scrap_ooo','upgrade','new_unit_out']));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_requests_shipment_context_check') THEN
    ALTER TABLE service_requests ADD CONSTRAINT service_requests_shipment_context_check
      CHECK (shipment_context IS NULL OR shipment_context = ANY (ARRAY['HERE','REPLACING_APP_HERE','REPLACING_APP_NOT_HERE']));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_requests_replacement_source_check') THEN
    ALTER TABLE service_requests ADD CONSTRAINT service_requests_replacement_source_check
      CHECK (replacement_source IS NULL OR replacement_source = ANY (ARRAY['new','stock']));
  END IF;
END $$;

-- ── Backfill every existing row per the migration plan's mapping table ──
-- Only touches rows where work_performed is still NULL (idempotent/safe
-- to re-run; never overwrites a row this has already processed).
--
-- Plain cases -- unambiguous, direct mapping, HERE for all of them since
-- the unit was genuinely physically at SoftWave for this work:
UPDATE service_requests SET work_performed='refurb', outcome='return_to_customer', shipment_context='HERE'
  WHERE work_done='REFURB' AND work_performed IS NULL;
UPDATE service_requests SET work_performed='repair', outcome='return_to_customer', shipment_context='HERE'
  WHERE work_done='REPAIR' AND work_performed IS NULL;
UPDATE service_requests SET work_performed='repair_refurb', outcome='return_to_customer', shipment_context='HERE'
  WHERE work_done='REPAIR-REFURB' AND work_performed IS NULL;
UPDATE service_requests SET work_performed='checked_cleaned', outcome='return_to_customer', shipment_context='HERE'
  WHERE work_done='CHECKED/CLEANED' AND work_performed IS NULL;
UPDATE service_requests SET work_performed='repair', outcome='to_mts', shipment_context='HERE'
  WHERE work_done='REPAIR-SENT TO MTS' AND work_performed IS NULL;
UPDATE service_requests SET work_performed='scrap_eval', outcome='scrap_ooo', shipment_context='HERE'
  WHERE work_done='SCRAP' AND work_performed IS NULL;

-- Exchange family: replacement_source inferred from a real, reliable
-- signal -- the "Used to replace: <clinic> · Work done: <label>" tech_notes
-- prefix is the exact marker the 2026-08-24 TRT Stock replacement flow
-- writes, and ONLY writes when the outgoing unit came from TRT Stock.
-- Its presence means stock; its absence defaults to new (the far more
-- common case, and getting this specific field wrong doesn't fabricate
-- service/DHR history the way a wrong work_performed would, so no review
-- flag needed here specifically).
UPDATE service_requests SET
    work_performed='none', outcome='exchange', shipment_context='REPLACING_APP_HERE',
    replacement_source = CASE WHEN tech_notes ILIKE 'Used to replace:%' THEN 'stock' ELSE 'new' END
  WHERE work_done='REPLACEMENT' AND work_performed IS NULL;
UPDATE service_requests SET
    work_performed='repair', outcome='exchange', shipment_context='REPLACING_APP_HERE',
    replacement_source = CASE WHEN tech_notes ILIKE 'Used to replace:%' THEN 'stock' ELSE 'new' END
  WHERE work_done='REPAIR-REPLACEMENT' AND work_performed IS NULL;
UPDATE service_requests SET
    work_performed='none', outcome='exchange', shipment_context='REPLACING_APP_NOT_HERE',
    replacement_source = CASE WHEN tech_notes ILIKE 'Used to replace:%' THEN 'stock' ELSE 'new' END
  WHERE work_done='REPLACEMENT FOR APP NOT HERE' AND work_performed IS NULL;

-- RETURN TO STOCK -- Isaac explicit: do NOT default to refurb, that
-- fabricates DHR history. unknown_legacy + review flag instead.
UPDATE service_requests SET
    work_performed='unknown_legacy', outcome='to_stock', shipment_context='HERE',
    work_performed_needs_review=true
  WHERE work_done='RETURN TO STOCK' AND work_performed IS NULL;

-- BAD CHIP -- moves out of Work Done per the plan; historical rows get
-- the same unknown_legacy treatment as RETURN TO STOCK (can't confirm
-- exact work performed from work_done alone either). Deliberately NOT
-- auto-adding 'faulty-chip' to parts_replaced even where tech_notes
-- describe a chip issue -- Isaac: "only where a human confirms it
-- actually happened." The flag below is what routes it to that review.
UPDATE service_requests SET
    work_performed='unknown_legacy', outcome='return_to_customer', shipment_context='HERE',
    work_performed_needs_review=true
  WHERE work_done='BAD CHIP' AND work_performed IS NULL;

-- NEW APP -- checked the actual 2 live rows before deciding anything
-- here (SW-1879, SW-1905): both have clinic_name='TRT Stock', not a real
-- customer clinic -- these are stock-intake events, not customer
-- exchange transactions, contradicting the plan's original assumption
-- that NEW APP records a customer-facing shipment. Genuinely ambiguous
-- both on work_performed AND outcome (unlike every other legacy value,
-- where only work_performed was ever in question) -- flagged for review
-- on both axes rather than guessing an outcome value that doesn't match
-- what these 2 real records actually look like.
UPDATE service_requests SET
    work_performed='unknown_legacy', outcome='to_stock', shipment_context=NULL,
    work_performed_needs_review=true
  WHERE work_done='NEW APP' AND work_performed IS NULL;

-- UPGRADE TO -- zero rows exist in production as of this migration
-- (confirmed via a live count before writing this), so this is here for
-- completeness/future new rows only, not a real backfill.
UPDATE service_requests SET work_performed='none', outcome='upgrade', shipment_context=NULL
  WHERE work_done='UPGRADE TO' AND work_performed IS NULL;

-- Rows with work_done IS NULL (nothing worked yet) deliberately get NO
-- backfill -- work_performed stays NULL, not 'none'. 'none' means "a
-- real decision that no bench work happened" (NEW APP/REPLACEMENT);
-- NULL means "nothing decided yet," which is what an in-progress job
-- with no work_done actually is.

-- ── stock_records (item 2's core-return schema) ─────────────────────────
-- Own table, not a column on applicators (Isaac's answer 3): a unit can
-- enter/leave the stock pool multiple times over its life, and a column
-- only holds current state, losing each stint's history -- exactly what
-- the Clinic A -> core return -> refurb -> Clinic B chain needs. Fits
-- this app's existing insert-only compliance posture (audit_log,
-- correction_records) rather than fighting it. Empty until the app code
-- that writes to it exists (a later phase) -- no historical data to
-- backfill into a workflow that didn't exist yet.
CREATE TABLE IF NOT EXISTS stock_records (
  stock_record_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_sn text NOT NULL,
  condition text NOT NULL CHECK (condition = ANY (ARRAY['quarantine','needs_work','ready','allocated','shipped'])),
  core_return_of_order_id text REFERENCES service_requests(request_id),
  source text CHECK (source = ANY (ARRAY['core_return','new_stock','manual'])),
  entered_at timestamptz NOT NULL DEFAULT now(),
  exited_at timestamptz,
  entered_by uuid,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_stock_records_app_sn ON stock_records(app_sn);
CREATE INDEX IF NOT EXISTS idx_stock_records_open ON stock_records(app_sn, condition) WHERE exited_at IS NULL;

ALTER TABLE stock_records ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS authenticated_softwavetrt ON stock_records;
CREATE POLICY authenticated_softwavetrt ON stock_records FOR ALL TO public USING (is_softwavetrt_user());

-- current_stock_state view (Isaac's answer 3): limits blast radius on
-- existing TRT Stock/Backlog reads -- one open (not-yet-exited) stint per
-- serial, so "is this applicator in TRT Stock right now" can be answered
-- from this view with minimal changes to that existing code, once it's
-- wired up in a later phase.
CREATE OR REPLACE VIEW current_stock_state AS
SELECT DISTINCT ON (app_sn)
  app_sn, stock_record_id, condition, core_return_of_order_id, source, entered_at
FROM stock_records
WHERE exited_at IS NULL
ORDER BY app_sn, entered_at DESC;
