-- Recharge Sheet real 1:1 PDF generation: shared refurb counter + generation log.
--
-- The refurb counter printed on the recharge sheet (#N) must be the same
-- number regardless of which shared workstation generates it -- this is a
-- multi-technician, multi-device shop floor, so the counter lives in
-- Supabase (source of truth) rather than browser localStorage, incremented
-- atomically server-side to avoid a read-then-write race.
--
-- Keyed on `${applicatorType}-${applicatorSerial}` (e.g. "OP155S-2151"),
-- NOT applicators.app_sn -- the recharge sheet's "Applicator Serial" is a
-- short (max 4-digit) MTS-specific number, a different identifier namespace
-- than this app's own inventory app_sn format (e.g. "OP155S009002"). A
-- dedicated table avoids requiring a matching applicators row to exist.

CREATE TABLE recharge_applicator_counters (
  applicator_key  TEXT PRIMARY KEY,
  refurb_count    INTEGER NOT NULL DEFAULT 0,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE recharge_applicator_counters ENABLE ROW LEVEL SECURITY;
CREATE POLICY "authenticated_softwavetrt" ON recharge_applicator_counters FOR ALL USING (is_softwavetrt_user());

CREATE OR REPLACE FUNCTION increment_refurb_count(p_applicator_key TEXT)
RETURNS INTEGER AS $$
DECLARE
  new_count INTEGER;
BEGIN
  INSERT INTO recharge_applicator_counters (applicator_key, refurb_count, updated_at)
  VALUES (p_applicator_key, 1, NOW())
  ON CONFLICT (applicator_key) DO UPDATE
    SET refurb_count = recharge_applicator_counters.refurb_count + 1, updated_at = NOW()
  RETURNING refurb_count INTO new_count;
  RETURN new_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

REVOKE EXECUTE ON FUNCTION increment_refurb_count(TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION increment_refurb_count(TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION increment_refurb_count(TEXT) TO authenticated;

-- Generation log -- every recharge-sheet PDF produced, with a full snapshot
-- of the data that went into it. This is a DHR/FDA-regulated document: if a
-- generated PDF is ever questioned, the exact inputs behind it need to be
-- reconstructable, not just filename/timestamp metadata.
CREATE TABLE recharge_generations (
  id                INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  filename          TEXT NOT NULL,
  generated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  technician        UUID NOT NULL REFERENCES users(user_id),
  applicator_type   TEXT NOT NULL,
  applicator_serial TEXT NOT NULL,
  refurb_count      INTEGER NOT NULL,
  status            TEXT NOT NULL DEFAULT 'complete',
  form_snapshot     JSONB NOT NULL
);
CREATE INDEX idx_recharge_gen_applicator ON recharge_generations(applicator_type, applicator_serial);

ALTER TABLE recharge_generations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "authenticated_softwavetrt" ON recharge_generations FOR ALL USING (is_softwavetrt_user());
