-- Important Spreadsheet is being repointed from "all unclaimed check-in
-- jobs" to "open priority alerts" (per the client: it's for shipments that
-- need expediting or customer-requested replacements, which Customer
-- Service logs via Flag Priority throughout the day) -- priority_alerts
-- needs the same Address field service_requests got in migration 35.
ALTER TABLE public.priority_alerts ADD COLUMN IF NOT EXISTS shipping_address TEXT;
