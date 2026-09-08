-- Phase 2 of the 2026-09-08 Workflow Refactor specs: "TRT Stock condition
-- states: NEEDS_WORK; AVAILABLE_FOR_ALLOCATION; ALLOCATED; HOLD;
-- SCRAPPED" (Compact spec) / "NEEDS_WORK, READY, ALLOCATED, SHIPPED,
-- HOLD, SCRAPPED" (Full spec). stock_records already exists (migration
-- 51, built during the earlier Work Done review, still completely empty
-- -- confirmed via COUNT(*) before writing this) with condition values
-- quarantine/needs_work/ready/allocated/shipped -- missing hold and
-- scrapped. Table is empty, so this is a pure constraint extension, zero
-- data to migrate.
ALTER TABLE stock_records DROP CONSTRAINT stock_records_condition_check;
ALTER TABLE stock_records ADD CONSTRAINT stock_records_condition_check
  CHECK (condition = ANY (ARRAY['quarantine','needs_work','ready','allocated','shipped','hold','scrapped']));
