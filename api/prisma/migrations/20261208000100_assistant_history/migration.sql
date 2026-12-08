-- AI-4: assistant options per account (sensitive actions switch) and saved chats.

CREATE TABLE "assistant_settings" (
    "organization_id" TEXT NOT NULL,
    "sensitive_actions" BOOLEAN NOT NULL DEFAULT false,
    "sensitive_changed_by" TEXT,
    "sensitive_changed_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assistant_settings_pkey" PRIMARY KEY ("organization_id")
);

CREATE TABLE "assistant_conversations" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "messages" JSONB NOT NULL DEFAULT '[]',
    "bubbles" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "assistant_conversations_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "assistant_conversations_user_id_branch_id_updated_at_idx"
    ON "assistant_conversations"("user_id", "branch_id", "updated_at");

ALTER TABLE "assistant_settings" ADD CONSTRAINT "assistant_settings_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "assistant_conversations" ADD CONSTRAINT "assistant_conversations_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
