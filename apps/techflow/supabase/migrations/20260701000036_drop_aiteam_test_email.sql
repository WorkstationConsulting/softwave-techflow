-- Narrows the TEMP test-login bypass (see 20260701000004) down to one
-- personal email instead of two -- theaiteam2025@gmail.com was never
-- actually used (no matching auth.users row existed), so this only tightens
-- access, it doesn't remove anything in use. Matching change in
-- apps/techflow/src/index.html's TEMP_TEST_EMAILS constant.
CREATE OR REPLACE FUNCTION is_softwavetrt_user()
RETURNS BOOLEAN AS $$
BEGIN
  RETURN (auth.jwt() ->> 'email') LIKE '%@softwavetrt.com'
    OR (auth.jwt() ->> 'email') = 'olujimitoben05@gmail.com';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
