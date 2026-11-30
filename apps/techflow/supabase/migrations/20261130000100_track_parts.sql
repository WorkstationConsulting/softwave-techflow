-- Isaac 2026-11-30: "in the team section click a part and click track" so it shows on the KPI Dashboard.
-- Adds one yes/no column to the parts list. Nothing else changes. The app hides the Track buttons until this has been run.
alter table public.repair_parts add column if not exists tracked boolean not null default false;
