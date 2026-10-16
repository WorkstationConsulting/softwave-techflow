-- Undo 86. Everyone goes back to the default menu for their role. Nothing else is touched.
BEGIN;
DROP FUNCTION IF EXISTS public.set_user_tab_access(uuid, uuid, text[], text[]);
DROP TABLE IF EXISTS public.user_tab_access;
COMMIT;
