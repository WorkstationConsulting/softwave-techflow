-- Client-requested (2026-09-16, Isaac, call transcript): Taylor checks
-- something in, it needs to move somewhere else (Credit Hold, Needs
-- Sorting, Out of Order, or straight to TRT Stock) before anyone's worked
-- it -- but the plain Ready Queue screen only ever offered a Grab button,
-- nothing to re-sort it. Isaac's own words: "let it be under her role...
-- if we give somebody else that role, they'll have those options, but
-- not just admins... admins shouldn't be able to just move apps to here."
--
-- Same established pattern as can_room_qc/can_final_qc/can_stage_ship
-- (migration 1) -- a real, independent permission column, not something
-- hardcoded to Taylor's name (the app's existing triageActionButtons
-- already has an APP.session?.name==='Taylor' check for a DIFFERENT,
-- narrower purpose -- whether a sort claims the job or leaves it
-- unclaimed -- left untouched; this is a new, separate permission for a
-- new, separate surface). Deliberately does NOT fold into the existing
-- role==='admin' check the way canFinalQC() does for Final QC -- Isaac
-- was explicit that admins should not get this automatically.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS can_triage_ready_queue BOOLEAN NOT NULL DEFAULT FALSE;

-- Grants it to Taylor right now, matching "for her ready queue" -- the
-- permission itself stays real and reassignable via the Team screen's own
-- toggle (added alongside this), not a hardcoded name check in the UI.
UPDATE public.users SET can_triage_ready_queue = TRUE WHERE name = 'Taylor';
