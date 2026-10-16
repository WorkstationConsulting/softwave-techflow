-- 86: who sees which tabs (Isaac 2026-10-16).
-- One row per person: hidden_tabs removes items from their side menu, extra_tabs adds menu items their role does not have by default,
-- can_manage marks the people who may change it. Purely additive: a new table and one function, no existing table or trigger touched.
-- The app shows exactly the same menus as before until a row exists for a person.
-- This only decides what is in the side menu. It is not a security wall: every signed-in company login can still read the same data.
-- The function takes the acting person as a parameter (the app's own two-stage login), the same way the other admin functions do.
BEGIN;

CREATE TABLE IF NOT EXISTS public.user_tab_access (
  user_id     uuid PRIMARY KEY REFERENCES public.users(user_id) ON DELETE CASCADE,
  hidden_tabs text[]  NOT NULL DEFAULT '{}',
  extra_tabs  text[]  NOT NULL DEFAULT '{}',
  can_manage  boolean NOT NULL DEFAULT false,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid
);

ALTER TABLE public.user_tab_access ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_tab_access_read ON public.user_tab_access;
CREATE POLICY user_tab_access_read ON public.user_tab_access FOR SELECT USING (is_softwavetrt_user());
-- No insert / update / delete policy on purpose: the app can only write through the function below.

CREATE OR REPLACE FUNCTION public.set_user_tab_access(p_actor uuid, p_user uuid, p_hidden text[], p_extra text[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT is_softwavetrt_user() THEN
    RAISE EXCEPTION 'not permitted' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM user_tab_access a JOIN users u ON u.user_id = a.user_id
                 WHERE a.user_id = p_actor AND a.can_manage AND u.active) THEN
    RAISE EXCEPTION 'Only an access manager can change who sees which tabs' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM users WHERE user_id = p_user) THEN
    RAISE EXCEPTION 'Unknown person' USING ERRCODE = 'P0002';
  END IF;
  -- can_manage is never changed here: it is set by hand, below.
  INSERT INTO user_tab_access (user_id, hidden_tabs, extra_tabs, updated_by)
  VALUES (p_user, COALESCE(p_hidden, '{}'), COALESCE(p_extra, '{}'), p_actor)
  ON CONFLICT (user_id) DO UPDATE
    SET hidden_tabs = EXCLUDED.hidden_tabs, extra_tabs = EXCLUDED.extra_tabs, updated_at = now(), updated_by = p_actor;
END;
$$;

REVOKE ALL ON FUNCTION public.set_user_tab_access(uuid, uuid, text[], text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_user_tab_access(uuid, uuid, text[], text[]) FROM anon;
GRANT EXECUTE ON FUNCTION public.set_user_tab_access(uuid, uuid, text[], text[]) TO authenticated;

COMMIT;

-- AFTER running the above, mark who may change tab access (run once, edit the name list as needed):
--   INSERT INTO user_tab_access (user_id, can_manage)
--   SELECT user_id, true FROM users WHERE name = 'Isaac'
--   ON CONFLICT (user_id) DO UPDATE SET can_manage = true;
