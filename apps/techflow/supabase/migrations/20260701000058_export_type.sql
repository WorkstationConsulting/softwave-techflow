-- Client-requested (2026-09-07, billing export spec): "Add a small
-- billing-export diagnostics summary for a selected date showing: Tech
-- Work Completed, Final QC Passed, Billing Entries Created, Shipped,
-- Shipment Verified, and Exported." The "Exported" count needs to know
-- whether the accounting export (not just the Audit Log export from
-- earlier today) was ever downloaded for a given date -- reusing
-- audit_log_exports rather than a second near-identical table, split by
-- a type column.
ALTER TABLE audit_log_exports
  ADD COLUMN IF NOT EXISTS export_type TEXT NOT NULL DEFAULT 'audit_log'
  CHECK (export_type IN ('audit_log', 'accounting'));
