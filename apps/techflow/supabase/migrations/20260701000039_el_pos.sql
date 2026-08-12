-- El_Pos (Full Reference Drive §12 on the Recharge Sheet) can now be
-- captured by the tech right on the Active Jobs card while doing REFURB/
-- REPAIR-REFURB work, instead of only being typed later on the Recharge
-- Sheet form itself -- carried through automatically when they use
-- "Fill Recharge Sheet" from their Recharge Drafts (see rcFillFromDraft).
-- Same shape as the Recharge Sheet's own rcElPos field: digits only, the
-- negative sign is a fixed display prefix there, not part of the stored
-- value.
ALTER TABLE public.service_requests ADD COLUMN IF NOT EXISTS el_pos TEXT;
