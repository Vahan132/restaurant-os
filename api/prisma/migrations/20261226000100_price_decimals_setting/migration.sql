-- PRICE-1: per-restaurant switch to show the fraction part of prices.
-- Display only (amounts stay in minor units); default off = whole amounts.
ALTER TABLE "restaurant_settings" ADD COLUMN "show_price_decimals" BOOLEAN NOT NULL DEFAULT false;
