-- BIZTYPE-1: kind of business (restaurant / bar / entertainment / mixed).
CREATE TYPE "BusinessType" AS ENUM ('RESTAURANT', 'BAR', 'ENTERTAINMENT', 'MIXED');
ALTER TABLE "organizations" ADD COLUMN "businessType" "BusinessType" NOT NULL DEFAULT 'RESTAURANT';
-- Accounts that already set up hourly rooms keep them: they become MIXED.
UPDATE "organizations" o SET "businessType" = 'MIXED'
WHERE EXISTS (
  SELECT 1 FROM "restaurant_tables" t JOIN "restaurants" r ON r."id" = t."restaurantId"
  WHERE r."organizationId" = o."id" AND t."kind" = 'ROOM' AND t."deletedAt" IS NULL
);
-- Recompute effective features on next use.
UPDATE "organizations" SET "enabledFeatures" = NULL;
