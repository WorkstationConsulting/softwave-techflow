-- Phase 4 of Isaac's 2026-09-08 "Final Service Event, Billing, Final QC
-- & Ad-Hoc Logic" redesign (§5/§6 -- "A and B remain separate physical
-- applicators... never copy A's work into B's history"; the outgoing
-- unit needs a real linked ID, not just its serial copied as text).
--
-- Audited: replacement_sn is already a real FK to applicators(app_sn),
-- but a physical applicator can have many service_requests rows over
-- its life -- serial alone doesn't say WHICH of the outgoing unit's own
-- service jobs is the relevant one (e.g. which REFURB actually made it
-- ready to go out). This column is that specific link: the ORIGINAL
-- (customer-facing) job's own outgoing_service_job_id points at the
-- outgoing unit's own service_requests row, so "was this replacement
-- unit itself serviced, and by which job" becomes a real, deterministic
-- FK lookup instead of a fuzzy runtime match-by-serial that could pick
-- the wrong one if the unit has multiple service jobs on file.
ALTER TABLE service_requests
  ADD COLUMN IF NOT EXISTS outgoing_service_job_id text REFERENCES service_requests(request_id);
