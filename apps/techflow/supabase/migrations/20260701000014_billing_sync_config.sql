-- Single-row config holding the connected billing/accounting Google Sheet's
-- Apps Script Web App URL + a shared secret, so any admin device can push
-- rows to it without hardcoding a URL in the app itself. Mirrors
-- sheet_sync_config's pattern exactly (that one is for the inbound master
-- tracking sheet; this one is for the outbound accounting/billing sheet
-- that gets a row pushed to it automatically on every Final QC Pass).
CREATE TABLE billing_sync_config (
  id            INTEGER PRIMARY KEY DEFAULT 1,
  webhook_url   TEXT,
  shared_secret TEXT,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by    UUID REFERENCES users(user_id),
  CONSTRAINT single_row CHECK (id = 1)
);
INSERT INTO billing_sync_config (id, webhook_url, shared_secret) VALUES (1, NULL, NULL);

ALTER TABLE billing_sync_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "authenticated_softwavetrt" ON billing_sync_config FOR ALL USING (is_softwavetrt_user());
