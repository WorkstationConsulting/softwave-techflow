-- Signed-out visitors no longer run the three audit helpers (Supabase advisor
-- anon_security_definer_function_executable). Triggers are unaffected: EXECUTE is
-- checked when a trigger is created, not when it fires. Rehearsed 12/29 in a
-- rolled-back transaction: staff edits and direct audit entries still log.
REVOKE EXECUTE ON FUNCTION public.audit_fill_context() FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.audit_person() FROM anon, PUBLIC;
REVOKE EXECUTE ON FUNCTION public.audit_record_change() FROM anon, PUBLIC;
GRANT EXECUTE ON FUNCTION public.audit_fill_context() TO authenticated;
GRANT EXECUTE ON FUNCTION public.audit_person() TO authenticated;
GRANT EXECUTE ON FUNCTION public.audit_record_change() TO authenticated;
