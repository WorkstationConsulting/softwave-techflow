-- 96 (OPTIONAL, run only after a company address exists for the developer): removes the one personal email address that is allowed to read all data, and tightens the company check.
-- Before: any address ending in @softwavetrt.com, OR one personal Gmail address, passes is_softwavetrt_user() and with it every row-level security policy.
-- After:  only addresses of the exact form name@softwavetrt.com pass (one "@", the company domain, any letter case). A personal account stops having access, so move to a @softwavetrt.com account FIRST.
-- The sign-in page has a matching list (TEMP_TEST_EMAILS); remove the address there in the same release.
-- Rollback: 20261114000096_remove_developer_exception_ROLLBACK.sql
CREATE OR REPLACE FUNCTION public.is_softwavetrt_user()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$ BEGIN RETURN lower(coalesce(auth.jwt() ->> 'email', '')) ~ '^[^@[:space:]]+@softwavetrt[.]com$'; END; $function$;
