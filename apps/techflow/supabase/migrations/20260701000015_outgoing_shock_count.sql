-- New tech-entered field, same shape as actual_shock_count: the shock
-- count measured on the unit at the time it's shipped back out, as
-- distinct from the customer-reported count at intake or the count
-- measured on arrival. Feeds the "Outgoing Shock Count" column on the
-- real billing/accounting spreadsheet.
ALTER TABLE service_requests ADD COLUMN outgoing_shock_count TEXT;
