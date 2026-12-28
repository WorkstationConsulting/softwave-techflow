-- Rollback of migration 102.
GRANT ALL ON public.design_updates_backup_20261215 TO anon, authenticated;
ALTER TABLE public.design_updates_backup_20261215 DISABLE ROW LEVEL SECURITY;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO anon;
