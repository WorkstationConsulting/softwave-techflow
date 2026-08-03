-- Important Spreadsheet (replaces the Customer Service tab) needs an
-- "Address" column matching the client's external shipping tracker -- the
-- one piece of that sheet TechFlow didn't already have a field for.
ALTER TABLE public.service_requests ADD COLUMN IF NOT EXISTS shipping_address TEXT;
