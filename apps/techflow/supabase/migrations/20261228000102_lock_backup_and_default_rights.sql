-- Migration 102 (APPLIED 2026-12-28 during the security review, with Tobiloba's go): locks the 12/15 safety copy and stops new tables starting open to the public.
-- design_updates_backup_20261215 was made with CREATE TABLE AS on 12/15: no row-level security, and the database's default rights gave the
-- signed-out (anon) role every right on it. The defaults are changed so a table created later gets no anon rights at all.
ALTER TABLE public.design_updates_backup_20261215 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.design_updates_backup_20261215 FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon;
