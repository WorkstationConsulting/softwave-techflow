-- Splits "Shipped" (reporting -- true the moment Final QC passes) from
-- "Confirmed Shipped" (Perry's physical box-and-scan confirmation) into two
-- separate, genuinely independent facts, per the client's explicit
-- clarification that these should NOT be the same thing.
--
-- Before this: Final QC pass parked a unit in 'pending_shipping' and it
-- only became 'shipped' once Perry scanned it -- which is exactly what
-- caused Units Shipped to read 0 for a real stretch (Perry's step being
-- the only path to "shipped" at all, and slow to complete). After this:
-- Final QC pass marks it 'shipped' immediately (billing_entries.
-- sent_out_at stamped then, same as it always was) for reporting/KPI
-- purposes; Scan to Ship now sets confirmed_shipped_at/by as an ADDITIVE
-- fact on an already-shipped record instead of doing the status
-- transition itself. shipped_by keeps its original meaning (see migration
-- 24) but is no longer the same moment as sent_out_at now that QC-pass and
-- Perry's confirmation are decoupled -- confirmed_shipped_by is who
-- actually did the physical confirmation.
ALTER TABLE public.billing_entries ADD COLUMN IF NOT EXISTS confirmed_shipped_at TIMESTAMPTZ;
ALTER TABLE public.billing_entries ADD COLUMN IF NOT EXISTS confirmed_shipped_by UUID REFERENCES public.users(user_id);
