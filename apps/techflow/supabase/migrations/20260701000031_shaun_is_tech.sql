-- Correction: Shaun (added in migration 30) is a tech, not CS. Flag
-- defaults (can_room_qc/can_final_qc/can_stage_ship all false) already
-- match the majority of active techs, so only the role changes.
UPDATE public.users SET role = 'tech' WHERE name = 'Shaun';
