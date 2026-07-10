-- Manufacturing Date, per client requirement. Lives on applicators (the
-- physical unit), not service_requests -- it's a fixed fact about the unit
-- itself, not something that changes per service event. Putting it on
-- service_requests would mean re-entering it (with real risk of conflicting
-- values) every single time the same physical applicator comes in again.
ALTER TABLE applicators ADD COLUMN manufacturing_date DATE;
