-- Click-to-sign for Leithan's electrical safety sign-off (Isaac,
-- 2026-08-27, needed same-day for a manufacturer demo). Purely additive
-- to recharge_generations -- every existing row has these NULL.
ALTER TABLE recharge_generations
  ADD COLUMN IF NOT EXISTS signed_by uuid,
  ADD COLUMN IF NOT EXISTS signed_by_name text,
  ADD COLUMN IF NOT EXISTS signed_at timestamptz;
