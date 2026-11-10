-- 92: group and colour for each Parts Replaced option (Isaac 2026-11-10 call: parts sorted under Motor / Push-Button / Pressure Sensor / Housing by dragging them in the Team section, with a colour so they stand out).
-- Two optional text columns on repair_parts. Purely additive: nothing else is touched and nothing is backfilled. The app works without it (it falls back to grouping by the part's name and says groups/colours need this step).
-- part_group holds one of: Motor, Push-Button, Pressure Sensor, Housing / Structural, Electrode / Other. color holds a hex colour from the five the Team screen offers.
-- Rollback: 20261110000092_repair_parts_group_color_ROLLBACK.sql
ALTER TABLE public.repair_parts ADD COLUMN IF NOT EXISTS part_group text;
ALTER TABLE public.repair_parts ADD COLUMN IF NOT EXISTS color text;
