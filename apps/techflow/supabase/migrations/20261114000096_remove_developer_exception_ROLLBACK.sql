-- Rollback for migration 96: restores the previous check (company domain plus the one personal address).
CREATE OR REPLACE FUNCTION public.is_softwavetrt_user()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$ BEGIN RETURN (auth.jwt() ->> 'email') LIKE '%@softwavetrt.com' OR (auth.jwt() ->> 'email') = 'olujimitoben05@gmail.com'; END; $function$;
