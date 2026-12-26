-- MAILBOX-2: per-person mailboxes. Each platform admin sees mail for their own
-- login email plus shared addresses assigned to them; read marks are per person.
CREATE TABLE "platform_mailbox_profiles" (
    "user_id" TEXT NOT NULL,
    "extra_addresses" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "signature" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "platform_mailbox_profiles_pkey" PRIMARY KEY ("user_id")
);

-- Read marks: one per (message, person). Marks without a person can't be kept.
DELETE FROM "platform_mailbox_reads" WHERE "read_by" IS NULL;
ALTER TABLE "platform_mailbox_reads" DROP CONSTRAINT "platform_mailbox_reads_pkey";
ALTER TABLE "platform_mailbox_reads" ALTER COLUMN "read_by" SET NOT NULL;
ALTER TABLE "platform_mailbox_reads" ADD CONSTRAINT "platform_mailbox_reads_pkey" PRIMARY KEY ("email_id", "read_by");
