-- Who actually clicked "Mark Boxed & Shipped" -- distinct from technician
-- (who did the refurb/repair work), since Perry's whole job is packing and
-- shipping, not hands-on repair, and he never appears as a job's technician.
-- Needed so Perry's My History can show what HE shipped, not an always-empty
-- list from filtering by technician.
ALTER TABLE billing_entries ADD COLUMN shipped_by UUID REFERENCES users(user_id);
