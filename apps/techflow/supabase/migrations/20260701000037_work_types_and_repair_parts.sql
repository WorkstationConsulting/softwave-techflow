-- Admin-manageable Work Done types and Parts Replaced/Reason options --
-- both were hardcoded arrays duplicated across the client (Quick Update's
-- static <option> list, Active Jobs' workOptions array, WORK_DONE_VALUES
-- for Excel-import normalization, and REPAIR_TAGS for the parts picker).
-- Moving both into real tables lets an admin add a new type/part without a
-- code deploy; the existing KPI charts (kpi_weekly_throughput,
-- kpi_top_repair_drivers) already group by whatever work_done/tag string
-- shows up in the data rather than a hardcoded list, so they pick up new
-- values automatically -- no separate "register this in the dashboard"
-- step needed.
--
-- work_done's rigid CHECK constraint is dropped for the same reason: an
-- admin-extensible list and a hardcoded SQL CHECK can't both be the source
-- of truth without a sync trigger, and the table is the one that's meant
-- to grow. RLS stays the same domain-only check every other table already
-- uses (is_softwavetrt_user()) -- consistent with the rest of this app,
-- "admin-only" for adding new options is enforced in the UI, same as
-- Team Management's "+Add Team Member" already works.
ALTER TABLE public.service_requests DROP CONSTRAINT IF EXISTS service_requests_work_done_check;

CREATE TABLE IF NOT EXISTS public.work_types (
  name TEXT PRIMARY KEY,
  active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.users(user_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.work_types ENABLE ROW LEVEL SECURITY;
CREATE POLICY "authenticated_softwavetrt" ON public.work_types FOR ALL USING (is_softwavetrt_user());

CREATE TABLE IF NOT EXISTS public.repair_parts (
  name TEXT PRIMARY KEY,
  active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.users(user_id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.repair_parts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "authenticated_softwavetrt" ON public.repair_parts FOR ALL USING (is_softwavetrt_user());

-- Seed with every value currently live across the 3 previously-hardcoded
-- lists (they'd drifted slightly -- CHECKED/CLEANED was in WORK_DONE_VALUES
-- but never actually offered as an option anywhere clickable -- preserved
-- here rather than silently dropped).
INSERT INTO public.work_types (name) VALUES
  ('REFURB'),('REPAIR'),('REPAIR-REFURB'),('REPAIR-REPLACEMENT'),('REPAIR-SENT TO MTS'),
  ('SCRAP'),('RETURN TO STOCK'),('NEW APP'),('BAD CHIP'),('REPLACEMENT'),
  ('REPLACEMENT FOR APP NOT HERE'),('CHECKED/CLEANED'),('UPGRADE TO')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.repair_parts (name) VALUES
  ('broken-pin-on-hyplug'),('electode-replaced'),('faulty-chip'),('housing-replaced'),
  ('motor-housing-cracked'),('motor-replaced'),('motor-washer-installed'),('motor-wire-short'),
  ('no-problem-found'),('pressure-sensor-replaced'),('pressure-sensor-upgrade'),
  ('pressure-sensor-wire-short'),('push-button-disconnected'),('push-button-replaced'),
  ('reflector-housing-cracked'),('SS-filter-replaced'),('strain-relief-repair'),('water-hose-leak')
ON CONFLICT (name) DO NOTHING;
