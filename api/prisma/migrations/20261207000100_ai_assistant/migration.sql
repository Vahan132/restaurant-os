-- AI-2: OpenAI / Claude / Gemini connections, per-job model choice, admin assistant.
ALTER TABLE "platform_ai_settings"
    ADD COLUMN "translation_provider" TEXT NOT NULL DEFAULT 'GEMINI',
    ADD COLUMN "translation_model" TEXT,
    ADD COLUMN "assistant_enabled" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "assistant_provider" TEXT NOT NULL DEFAULT 'ANTHROPIC',
    ADD COLUMN "assistant_model" TEXT,
    ADD COLUMN "assistant_monthly_limit" INTEGER NOT NULL DEFAULT 300;

CREATE TABLE "platform_ai_providers" (
    "provider" TEXT NOT NULL,
    "base_url" TEXT,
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

    CONSTRAINT "platform_ai_providers_pkey" PRIMARY KEY ("provider")
);

CREATE TABLE "assistant_usage" (
    "organization_id" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "requests" INTEGER NOT NULL DEFAULT 0,
    "input_tokens" INTEGER NOT NULL DEFAULT 0,
    "output_tokens" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assistant_usage_pkey" PRIMARY KEY ("organization_id", "month")
);

ALTER TABLE "assistant_usage" ADD CONSTRAINT "assistant_usage_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
