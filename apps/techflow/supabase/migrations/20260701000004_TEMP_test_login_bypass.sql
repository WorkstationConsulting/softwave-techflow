-- ⚠️ TEMPORARY — REMOVE BEFORE REAL LAUNCH ⚠️
--
-- Allows two personal gmail addresses to authenticate past the
-- @softwavetrt.com restriction, purely so the app could be smoke-tested end
-- to end before a real @softwavetrt.com inbox / Azure SSO was available.
-- Matching relaxation lives in apps/techflow/src/index.html's
-- TEMP_TEST_EMAILS constant — remove both together.
--
-- To revert: run the CREATE OR REPLACE below with just the @softwavetrt.com
-- check (matching is_softwavetrt_user() in 20260701000001_initial_schema.sql),
-- then delete both this file and the frontend's TEMP_TEST_EMAILS block.

CREATE OR REPLACE FUNCTION is_softwavetrt_user()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN (auth.jwt() ->> 'email') LIKE '%@softwavetrt.com'
    OR (auth.jwt() ->> 'email') IN ('theaiteam2025@gmail.com', 'olujimitoben05@gmail.com');
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
