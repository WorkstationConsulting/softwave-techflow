-- Client-requested (2026-08-15 call): "View Only" toggle for accounts like
-- the Operational Director -- can see statuses without being able to
-- change anything. Enforced client-side only, same as every other
-- role-based restriction in this app (is_softwavetrt_user() is the real
-- DB-level security boundary; role checks are a UI convenience, not a
-- security control, consistent with precedent throughout).
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS view_only BOOLEAN NOT NULL DEFAULT false;
