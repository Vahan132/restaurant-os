-- MONITOR-1: platform-wide monitoring log (requests, errors, crashes, client reports).
CREATE TYPE "MonitorEventKind" AS ENUM ('REQUEST', 'CLIENT', 'LOG', 'JOB', 'CRASH', 'SYSTEM');

CREATE TYPE "MonitorLevel" AS ENUM ('INFO', 'WARN', 'ERROR', 'FATAL');

CREATE TABLE "monitor_events" (
    "id" TEXT NOT NULL,
    "kind" "MonitorEventKind" NOT NULL,
    "level" "MonitorLevel" NOT NULL,
    "source" TEXT NOT NULL,
    "request_id" TEXT,
    "method" TEXT,
    "path" TEXT,
    "route" TEXT,
    "status_code" INTEGER,
    "duration_ms" INTEGER,
    "action" TEXT,
    "error_code" TEXT,
    "message" TEXT,
    "stack" TEXT,
    "context" JSONB,
    "actor_type" TEXT,
    "actor_id" TEXT,
    "organization_id" TEXT,
    "restaurant_id" TEXT,
    "branch_id" TEXT,
    "ip" TEXT,
    "user_agent" TEXT,
    "app_version" TEXT,
    "fingerprint" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "monitor_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "monitor_events_created_at_idx" ON "monitor_events"("created_at");
CREATE INDEX "monitor_events_level_created_at_idx" ON "monitor_events"("level", "created_at");
CREATE INDEX "monitor_events_kind_created_at_idx" ON "monitor_events"("kind", "created_at");
CREATE INDEX "monitor_events_organization_id_created_at_idx" ON "monitor_events"("organization_id", "created_at");
CREATE INDEX "monitor_events_restaurant_id_created_at_idx" ON "monitor_events"("restaurant_id", "created_at");
CREATE INDEX "monitor_events_actor_id_created_at_idx" ON "monitor_events"("actor_id", "created_at");
CREATE INDEX "monitor_events_request_id_idx" ON "monitor_events"("request_id");
CREATE INDEX "monitor_events_fingerprint_created_at_idx" ON "monitor_events"("fingerprint", "created_at");
