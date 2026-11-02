-- 90: which clinic got the replacement (Isaac 2026-11-02, Taylor's TRT Stock check-in: "see who replaced it or the clinic that got the replacement. Two boxes").
-- One optional text column on the separate Clinic Replaced TRT Stock list from migration 87. Purely additive: no other table, trigger or function is touched and nothing is backfilled.
-- The app works without it (it saves the row without the clinic and says so).
-- Rollback: 20261102000090_replaced_stock_clinic_ROLLBACK.sql
ALTER TABLE public.clinic_replaced_stock ADD COLUMN IF NOT EXISTS replaced_clinic text;
