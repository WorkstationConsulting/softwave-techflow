-- Persist a confirmed column mapping for the connected Google Sheet, so
-- "Sync Now" never has to guess column names on every run. Auto-guessing by
-- keyword only gets you so far -- any real-world sheet with unexpected
-- header wording (e.g. "Unit SN" instead of anything the guess list covers)
-- will eventually fail it. A one-time manual confirmation, saved here and
-- reused automatically, is robust regardless of how a given sheet's columns
-- are actually labeled.
ALTER TABLE sheet_sync_config ADD COLUMN column_mapping JSONB;
