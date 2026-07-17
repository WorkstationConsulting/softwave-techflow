-- Inbound Google Sheet Sync feature removed entirely (Sync Now, column
-- mapping, "needs_sorting" auto-import) -- the outbound accounting/billing
-- sheet push (billing_sync_config) is a separate feature and is unaffected.
-- service_requests.sheet_row_key is left in place (harmless, historical --
-- was the dedup key for already-synced rows) since nothing depends on this
-- table to define it.
DROP TABLE IF EXISTS sheet_sync_config;
