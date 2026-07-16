-- A tech-pasted link to the provider's form for a job, same shape as
-- tech_notes. Feeds the "Backup Sheets" column on the real billing
-- spreadsheet directly -- replaces the earlier Recharge-Sheet-PDF-based
-- lookup (file 16/17), since the real mechanism is simpler: a link the
-- tech has and pastes in, not something auto-derived from a different tool.
ALTER TABLE service_requests ADD COLUMN provider_form_link TEXT;
