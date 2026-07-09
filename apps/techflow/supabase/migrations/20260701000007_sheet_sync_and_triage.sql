-- Google Sheet sync + Taylor's triage workflow.
--
-- Taylor checks units in on a Google Sheet (already her existing workflow).
-- "Sync Now" in the app pulls that sheet in as 'needs_sorting' units on the
-- new Checked In screen, where she classifies each into Refurb / Repair /
-- RTS-TRT Stock / Out of Order. Refurb and Repair flow into the Ready Queue
-- (status becomes 'checked_in', same as any other check-in). RTS goes
-- straight to inventory ('stocked', terminal — never enters the Ready
-- Queue). Out of Order holds in its own tab until someone re-sorts it into
-- Repair or Refurb later.

-- Widen status enum for the three new states.
ALTER TABLE service_requests DROP CONSTRAINT service_requests_status_check;
ALTER TABLE service_requests ADD CONSTRAINT service_requests_status_check
  CHECK (status IN (
    'checked_in','in_progress','pending_qc','pending_room_qc','pending_final_qc',
    'failed_qc','pending_shipping','shipped','voided',
    'needs_sorting','out_of_order','stocked'
  ));

-- Single-row config holding the connected Google Sheet URL, so "Sync Now"
-- works from any admin device, not just whichever browser first set it up.
CREATE TABLE sheet_sync_config (
  id          INTEGER PRIMARY KEY DEFAULT 1,
  sheet_url   TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by  UUID REFERENCES users(user_id),
  CONSTRAINT single_row CHECK (id = 1)
);
INSERT INTO sheet_sync_config (id, sheet_url) VALUES (1, NULL);

ALTER TABLE sheet_sync_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "authenticated_softwavetrt" ON sheet_sync_config FOR ALL USING (is_softwavetrt_user());

-- Dedup key so "Sync Now" can be run repeatedly against a sheet that keeps
-- growing (Taylor's whole check-in history) without re-importing rows
-- already pulled in on a prior sync. NULL for every other creation path
-- (manual check-in, ad-hoc, Excel import) -- Postgres allows unlimited NULLs
-- under a UNIQUE constraint, so this never collides with non-sheet rows.
-- Key format used by the frontend: `${googleSheetFileId}__${rowIndex}` --
-- stable as long as Taylor's sheet is append-only (rows never reordered or
-- deleted upstream).
ALTER TABLE service_requests ADD COLUMN sheet_row_key TEXT UNIQUE;
