-- TechFlow — Perry Final QC Restriction
-- Explicitly revokes Perry's delegated Final QC toggle. Workflow design:
-- Perry = Stage & Ship step only (Awaiting Shipping + Box & Ship panels),
-- never Final QC. Leithan = Final QC. Taylor/Terence = Full admin.

UPDATE users
SET can_final_qc = FALSE
WHERE name = 'Perry';
