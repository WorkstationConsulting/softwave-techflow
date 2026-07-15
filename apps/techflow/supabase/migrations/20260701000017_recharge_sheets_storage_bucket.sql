-- Private Storage bucket that Recharge Sheet PDFs get uploaded to at
-- generation time (see rcConfirmGenerate in index.html), so a generated
-- PDF has a real, permanent, re-downloadable URL instead of only ever
-- existing as a one-time local browser download. Private (not public)
-- since these are FDA-adjacent device service records -- access is a
-- long-lived signed URL generated at upload time, gated by the same
-- is_softwavetrt_user() check every other table in this app already uses.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('recharge-sheets', 'recharge-sheets', false, 10485760, ARRAY['application/pdf']);

CREATE POLICY "authenticated_softwavetrt_select" ON storage.objects
  FOR SELECT USING (bucket_id = 'recharge-sheets' AND is_softwavetrt_user());
CREATE POLICY "authenticated_softwavetrt_insert" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'recharge-sheets' AND is_softwavetrt_user());
