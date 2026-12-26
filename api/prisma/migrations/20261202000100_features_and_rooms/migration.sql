-- FEATURES-1: per-organization feature switches.
ALTER TABLE "organizations" ADD COLUMN "featureOverrides" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "organizations" ADD COLUMN "enabledFeatures" JSONB;

-- New feature codes are part of every existing plan (super admin can untick them).
UPDATE "plans"
SET "features" = jsonb_set("features", '{enabledModules}',
      COALESCE("features"->'enabledModules', '[]'::jsonb) || '["ROOMS"]'::jsonb)
WHERE NOT (COALESCE("features"->'enabledModules', '[]'::jsonb) ? 'ROOMS');
UPDATE "plans"
SET "features" = jsonb_set("features", '{enabledModules}',
      COALESCE("features"->'enabledModules', '[]'::jsonb) || '["CONSUMER_APP"]'::jsonb)
WHERE NOT (COALESCE("features"->'enabledModules', '[]'::jsonb) ? 'CONSUMER_APP');

-- ROOMS-1: hourly rooms.
CREATE TYPE "TableKind" AS ENUM ('TABLE', 'ROOM');
ALTER TABLE "restaurant_tables" ADD COLUMN "kind" "TableKind" NOT NULL DEFAULT 'TABLE';
ALTER TABLE "restaurant_tables" ADD COLUMN "hourlyRateAmount" INTEGER;
ALTER TABLE "restaurant_tables" ADD COLUMN "graceMinutes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "restaurant_tables" ADD COLUMN "timeAdgCode" TEXT;
ALTER TABLE "restaurant_tables" ADD COLUMN "timeDep" TEXT;

CREATE TABLE "room_timers" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "tableId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedById" TEXT,
    "stoppedAt" TIMESTAMP(3),
    "stoppedById" TEXT,
    "hourlyRateAmount" INTEGER NOT NULL,
    "graceMinutes" INTEGER NOT NULL DEFAULT 0,
    "chargedHours" INTEGER,
    "chargedAmount" INTEGER,
    "orderItemId" TEXT,
    "discarded" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "room_timers_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "room_timers_restaurantId_branchId_idx" ON "room_timers"("restaurantId", "branchId");
CREATE INDEX "room_timers_orderId_idx" ON "room_timers"("orderId");
CREATE INDEX "room_timers_tableId_idx" ON "room_timers"("tableId");
-- At most one running timer per room (Prisma can't express a filtered index).
CREATE UNIQUE INDEX "room_timers_one_running_per_table" ON "room_timers"("tableId") WHERE "stoppedAt" IS NULL;
