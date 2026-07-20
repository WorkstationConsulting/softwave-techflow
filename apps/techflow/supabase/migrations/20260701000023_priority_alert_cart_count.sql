-- Cartridge count on a priority alert, shown only when App Type is a
-- cartridge type (100 CART / S CART) -- same free-text shape as
-- cartridges_received/cartridges_sent elsewhere ("2 Blue, 1 Clear" style),
-- for consistency with how cartridge counts are recorded everywhere else.
ALTER TABLE priority_alerts ADD COLUMN cart_count TEXT;
