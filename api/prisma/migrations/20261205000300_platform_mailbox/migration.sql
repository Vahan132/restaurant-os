-- MAILBOX-1: Platform Admin mailbox over Resend (messages stay in Resend).
ALTER TABLE "platform_email_settings" ADD COLUMN "mailbox_addresses" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "platform_email_settings" ADD COLUMN "mailbox_signature" TEXT;

CREATE TABLE "platform_mailbox_reads" (
    "email_id" TEXT NOT NULL,
    "read_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_by" TEXT,
    CONSTRAINT "platform_mailbox_reads_pkey" PRIMARY KEY ("email_id")
);
