-- Links a Recharge Sheet generation to a specific service job (optional --
-- the Recharge Sheet tool is a standalone MTS-form generator keyed on a
-- short 4-digit MTS serial, a different identifier namespace than the
-- app's own app_sn; a tech can optionally tag a generation with the real
-- app_sn so it can be found later) and stores where its PDF landed in
-- Supabase Storage. Used by the billing sheet push's "Backup Sheets"
-- column to find the right PDF for a given job.
ALTER TABLE recharge_generations ADD COLUMN app_sn TEXT REFERENCES applicators(app_sn);
ALTER TABLE recharge_generations ADD COLUMN pdf_path TEXT;
ALTER TABLE recharge_generations ADD COLUMN pdf_url TEXT;
CREATE INDEX idx_recharge_gen_app_sn ON recharge_generations(app_sn);
