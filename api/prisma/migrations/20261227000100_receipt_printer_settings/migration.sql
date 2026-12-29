-- PRINT-1: per-restaurant receipt-printer config for direct printing from the POS
-- browser (WebUSB / Web Serial). Additive; defaults keep the feature off.
ALTER TABLE "restaurant_settings"
  ADD COLUMN "receipt_printer_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "receipt_printer_connection" TEXT NOT NULL DEFAULT 'USB',
  ADD COLUMN "receipt_printer_paper_width_mm" INTEGER NOT NULL DEFAULT 80,
  ADD COLUMN "receipt_printer_baud_rate" INTEGER NOT NULL DEFAULT 9600,
  ADD COLUMN "receipt_printer_auto_print" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "receipt_printer_cut_paper" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "receipt_printer_open_drawer" BOOLEAN NOT NULL DEFAULT false;
