-- AI-1: platform AI provider settings (Gemini), singleton row "default".
CREATE TABLE "platform_ai_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "provider" TEXT NOT NULL DEFAULT 'GEMINI',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "model" TEXT NOT NULL DEFAULT 'gemini-2.5-flash',
    "api_key_last4" TEXT,
    "api_key_cipher" BYTEA,
    "api_key_iv" BYTEA,
    "api_key_auth_tag" BYTEA,
    "dek_cipher" BYTEA,
    "dek_iv" BYTEA,
    "dek_auth_tag" BYTEA,
    "kek_version" INTEGER,
    "last_test_at" TIMESTAMP(3),
    "last_test_ok" BOOLEAN,
    "last_test_error" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "platform_ai_settings_pkey" PRIMARY KEY ("id")
);

-- CONTENT-1: bundled content snapshot per surface.
CREATE TABLE "site_content_catalogs" (
    "id" TEXT NOT NULL,
    "surface" TEXT NOT NULL,
    "catalog" JSONB NOT NULL,
    "synced_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "site_content_catalogs_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "site_content_catalogs_surface_key" ON "site_content_catalogs"("surface");

-- CONTENT-1: per-key, per-locale content overrides edited in Platform Admin.
CREATE TABLE "site_content_overrides" (
    "id" TEXT NOT NULL,
    "surface" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "updated_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "site_content_overrides_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "site_content_overrides_surface_locale_key_key" ON "site_content_overrides"("surface", "locale", "key");
CREATE INDEX "site_content_overrides_surface_locale_idx" ON "site_content_overrides"("surface", "locale");
