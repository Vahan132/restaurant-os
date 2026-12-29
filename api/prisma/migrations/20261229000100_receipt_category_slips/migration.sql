-- PRINT-2: after the receipt, the POS prints one small slip per menu category
-- (the customer hands each slip over to collect that part of the order).
-- Categories are stored by `code` (stable across branches); empty = all.
-- Additive; defaults keep the feature off.
ALTER TABLE "restaurant_settings"
  ADD COLUMN "receipt_printer_category_slips" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "receipt_printer_category_slip_codes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
