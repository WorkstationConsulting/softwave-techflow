-- Rollback of 20261110000092_repair_parts_group_color.sql. Drops the two optional columns (saved groups and colours are lost; the parts themselves stay).
ALTER TABLE public.repair_parts DROP COLUMN IF EXISTS part_group;
ALTER TABLE public.repair_parts DROP COLUMN IF EXISTS color;
