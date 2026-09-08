-- Phase 1 (schema audit) of the 2026-09-08 Compact/Full Workflow Refactor
-- specs: "the Work Performed refactor is correct, but Outcome should not
-- be responsible for both unit disposition and customer fulfillment."
-- Splits the existing `outcome` column's two conflated concepts into two
-- real columns -- purely additive, `outcome` itself untouched and stays
-- the source every existing screen/export reads.
--
-- unit_disposition:  what happens to THIS physical applicator
--   (RETURN_TO_CUSTOMER | RETURN_TO_TRT_STOCK | SEND_TO_MTS | SCRAP | HOLD)
-- customer_fulfillment: how the customer/clinic is resolved
--   (SAME_UNIT | TRT_STOCK_REPLACEMENT | NEW_APP | UPGRADE | NONE)
ALTER TABLE service_requests
  ADD COLUMN IF NOT EXISTS unit_disposition text,
  ADD COLUMN IF NOT EXISTS customer_fulfillment text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_requests_unit_disposition_check') THEN
    ALTER TABLE service_requests ADD CONSTRAINT service_requests_unit_disposition_check
      CHECK (unit_disposition IS NULL OR unit_disposition = ANY (ARRAY['RETURN_TO_CUSTOMER','RETURN_TO_TRT_STOCK','SEND_TO_MTS','SCRAP','HOLD']));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_requests_customer_fulfillment_check') THEN
    ALTER TABLE service_requests ADD CONSTRAINT service_requests_customer_fulfillment_check
      CHECK (customer_fulfillment IS NULL OR customer_fulfillment = ANY (ARRAY['SAME_UNIT','TRT_STOCK_REPLACEMENT','NEW_APP','UPGRADE','NONE']));
  END IF;
END $$;

-- Backfill: only the deterministic mappings. Checked real data before
-- writing this (135 return_to_customer, 17 exchange, 13 to_mts, 6
-- to_stock, 1 scrap_ooo, 0 upgrade/new_unit_out on file).
--
-- return_to_customer, to_stock, to_mts, scrap_ooo are unambiguous on
-- BOTH axes -- the existing outcome value alone fully determines both
-- new fields.
UPDATE service_requests SET unit_disposition='RETURN_TO_CUSTOMER', customer_fulfillment='SAME_UNIT'
  WHERE outcome='return_to_customer' AND unit_disposition IS NULL;
UPDATE service_requests SET unit_disposition='RETURN_TO_TRT_STOCK', customer_fulfillment='NONE'
  WHERE outcome='to_stock' AND unit_disposition IS NULL;
UPDATE service_requests SET unit_disposition='SEND_TO_MTS', customer_fulfillment='NONE'
  WHERE outcome='to_mts' AND unit_disposition IS NULL;
UPDATE service_requests SET unit_disposition='SCRAP', customer_fulfillment='NONE'
  WHERE outcome='scrap_ooo' AND unit_disposition IS NULL;
UPDATE service_requests SET unit_disposition='RETURN_TO_CUSTOMER', customer_fulfillment='UPGRADE'
  WHERE outcome='upgrade' AND unit_disposition IS NULL;

-- 'exchange' is genuinely ambiguous on customer_fulfillment (could be
-- TRT_STOCK_REPLACEMENT or NEW_APP depending on replacement_source, which
-- IS on file -- but unit_disposition, what happened to the ORIGINAL
-- broken unit, is not recorded anywhere in the current schema at all; a
-- real gap the current UI never captured, not something to guess).
-- customer_fulfillment alone is derivable from replacement_source; leave
-- unit_disposition NULL rather than invent it.
UPDATE service_requests SET customer_fulfillment = CASE replacement_source WHEN 'stock' THEN 'TRT_STOCK_REPLACEMENT' WHEN 'new' THEN 'NEW_APP' ELSE NULL END
  WHERE outcome='exchange' AND customer_fulfillment IS NULL;
