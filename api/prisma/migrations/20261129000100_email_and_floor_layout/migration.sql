-- FLOOR-PLAN-1: room plan (outline, fixtures, table positions) per floor.
ALTER TABLE "floors" ADD COLUMN "layout" JSONB;

-- EMAIL-1: platform outbound email settings (Resend), singleton row "default".
CREATE TABLE "platform_email_settings" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "api_key_last4" TEXT,
    "api_key_cipher" BYTEA,
    "api_key_iv" BYTEA,
    "api_key_auth_tag" BYTEA,
    "dek_cipher" BYTEA,
    "dek_iv" BYTEA,
    "dek_auth_tag" BYTEA,
    "kek_version" INTEGER,
    "from_name" TEXT NOT NULL DEFAULT 'ArtRestOS',
    "no_reply_email" TEXT NOT NULL DEFAULT 'no-reply@artrestos.am',
    "support_email" TEXT NOT NULL DEFAULT 'support@artrestos.am',
    "last_test_at" TIMESTAMP(3),
    "last_test_ok" BOOLEAN,
    "last_test_error" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "platform_email_settings_pkey" PRIMARY KEY ("id")
);

-- SIGNUP-VERIFY-1: email verification tokens for self-serve signups.
CREATE TABLE "email_verification_tokens" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "verified_at" TIMESTAMP(3),
    "last_sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "email_verification_tokens_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "email_verification_tokens_user_id_key" ON "email_verification_tokens"("user_id");
CREATE UNIQUE INDEX "email_verification_tokens_token_hash_key" ON "email_verification_tokens"("token_hash");
