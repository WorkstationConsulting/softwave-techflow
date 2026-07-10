-- Fixes the recharge sheet's "Recharge Count: #N since <date>" to be real,
-- queried data instead of a hardcoded placeholder date.
--
-- 1. Composite (applicator_type, applicator_serial) primary key instead of
--    a concatenated "TYPE-SERIAL" text key -- avoids string-splitting to
--    recover the parts, and is a direct match for the requirement "match by
--    BOTH Applicator Number AND Applicator Type, never Number alone."
-- 2. The count is seeded, the first time a given applicator is ever seen,
--    from a real query against recharge_generations (COUNT + MIN(generated_at))
--    -- not just started at 0 -- so it's grounded in the actual historical
--    log. Every increment after that is a plain atomic UPDATE, safe under
--    concurrent devices (two techs generating for the same applicator at
--    once can never get the same number).
-- 3. first_generated_at is that real earliest-record timestamp (or "now"
--    only if there's genuinely no prior history for that applicator).

DROP FUNCTION IF EXISTS increment_refurb_count(TEXT);
DROP TABLE IF EXISTS recharge_applicator_counters;

CREATE TABLE recharge_applicator_counters (
  applicator_type    TEXT NOT NULL,
  applicator_serial  TEXT NOT NULL,
  refurb_count       INTEGER NOT NULL DEFAULT 0,
  first_generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (applicator_type, applicator_serial)
);
ALTER TABLE recharge_applicator_counters ENABLE ROW LEVEL SECURITY;
CREATE POLICY "authenticated_softwavetrt" ON recharge_applicator_counters FOR ALL USING (is_softwavetrt_user());

CREATE OR REPLACE FUNCTION increment_refurb_count(p_applicator_type TEXT, p_applicator_serial TEXT)
RETURNS JSONB AS $$
DECLARE
  v_count INTEGER;
  v_since TIMESTAMPTZ;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM recharge_applicator_counters
    WHERE applicator_type = p_applicator_type AND applicator_serial = p_applicator_serial
  ) THEN
    SELECT COUNT(*), MIN(generated_at) INTO v_count, v_since
    FROM recharge_generations
    WHERE applicator_type = p_applicator_type AND applicator_serial = p_applicator_serial;

    INSERT INTO recharge_applicator_counters
      (applicator_type, applicator_serial, refurb_count, first_generated_at, updated_at)
    VALUES (p_applicator_type, p_applicator_serial, v_count, COALESCE(v_since, NOW()), NOW());
  END IF;

  UPDATE recharge_applicator_counters
    SET refurb_count = refurb_count + 1, updated_at = NOW()
    WHERE applicator_type = p_applicator_type AND applicator_serial = p_applicator_serial
    RETURNING refurb_count, first_generated_at INTO v_count, v_since;

  RETURN jsonb_build_object('count', v_count, 'since', v_since);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

REVOKE EXECUTE ON FUNCTION increment_refurb_count(TEXT, TEXT) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION increment_refurb_count(TEXT, TEXT) FROM anon;
GRANT EXECUTE ON FUNCTION increment_refurb_count(TEXT, TEXT) TO authenticated;
