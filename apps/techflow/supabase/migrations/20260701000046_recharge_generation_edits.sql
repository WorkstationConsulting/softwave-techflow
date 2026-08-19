-- Client-requested (2026-08-19): let a tech edit a past Recharge Sheet
-- generation from Recent Generations. Never overwrites the original --
-- recharge_generations stays append-only (a DHR/FDA-regulated log, see
-- migration 8's own comment), consistent with the existing "this creates
-- an additional sheet, it does not replace the others" regen-warning
-- behavior. An edit just inserts a new row and links it back to the one
-- it was edited from, same "append, don't mutate" shape as
-- correction_records/void_records elsewhere in this app.
ALTER TABLE recharge_generations
  ADD COLUMN edited_from_id INTEGER REFERENCES recharge_generations(id);

CREATE INDEX idx_recharge_gen_edited_from ON recharge_generations(edited_from_id);
