-- Client-requested (2026-09-07 call, Isaac): a way to know if Amanda's
-- daily audit log export for accounting actually happened -- "if she
-- doesn't download for a certain day she can get notified." Requires
-- actually recording every export (who, when, what date range) so a
-- later check can ask "does any recorded export cover this day" --
-- nothing to check against without this.
CREATE TABLE audit_log_exports (
  export_id     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exported_by   UUID NOT NULL REFERENCES users(user_id),
  exported_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  range_start   DATE NOT NULL,
  range_end     DATE NOT NULL
);

CREATE INDEX idx_audit_log_exports_by_user ON audit_log_exports(exported_by, range_start, range_end);

ALTER TABLE audit_log_exports ENABLE ROW LEVEL SECURITY;

-- Same blanket policy every other operational table in this app uses --
-- see customers/service_requests/etc. for the established pattern.
CREATE POLICY "authenticated_softwavetrt" ON audit_log_exports FOR ALL USING (is_softwavetrt_user());
