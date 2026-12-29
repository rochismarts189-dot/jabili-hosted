-- When the counter took the money for an order. Empty means it is still on the table's bill.
ALTER TABLE tickets ADD COLUMN paid INTEGER;
