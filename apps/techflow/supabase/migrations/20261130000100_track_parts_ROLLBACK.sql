-- Undo for 20261130000100_track_parts.sql. Removes which parts were being tracked; no job data is touched.
alter table public.repair_parts drop column if exists tracked;
